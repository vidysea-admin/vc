# Remaining VC build plan — 2026-11-11

Owner: remaining-plan. Status: planning complete; implementation and acceptance are not claimed.

Scope: independent source inspection and this report only. Umesh's current order is **finish the existing application-draft core first; portal work later; prepare evaluation tooling without inventing an expert rubric or score**. No tests, external calls, production access, source edits, delegation, commits or pushes were performed. Existing edits and all historical checker cycles remain intact. D:/vc remains paused/protected; its established qa/.delivery registry is not a second product workspace to resume.

Paths below use `child/` for D:/vc/.worktrees/vc-completion and `draft/` for C:/Users/Lenovo/.codex/worktrees/application-draft-core/vc. Line references describe the inspected snapshot; re-resolve them before an edit. Child HEAD was 52a877e8bf1e7242ba4072617b700b44e9eb5748, branch codex/vc-completion; it already contained unrelated tracked/untracked work. Draft HEAD is detached at 13207bd024e6d5e3e01c07843a12d40a9b53c56c, with four modified product/test files and the modified inline manifest, not a new feature commit.

## Grounded starting point

| Area | Observed state | What remains |
|---|---|---|
| T038 generic application-draft core | Four-file implementation exists only in the registered isolated draft checkout. Cycle1 hashes still match the frozen manifest and Checker A PASS. | Checker B closure/budget route, bounded acceptance, child integration and current-base validation. Full portal/P2 outcome remains separate. |
| B22 counsellor evaluation | Existing grader, rubric loader and renderer have retained cycle0 checked-PASS evidence; present in child source. | Runnable offline entrypoint and real walk intake/reporting. Expert reference and measured expert comparison remain unavailable. |
| T050 card feedback | Engine explicitly throws CardFeedbackUnavailableError; API returns 503 and OpenAPI says nothing persisted. | Real issuance receipt, durable feedback, authenticated lifecycle binding, idempotency, privacy and client readback. |
| Counsellor cards UI | Engine/API cards and prebrief seams exist; current reference components are ApprovalScreen and NewSessionForm. No live-card component/route was found in the inspected child UI inventory. | Local authenticated workspace/panel and delivery to the client-owned UI; source/API existence does not establish usable cards. |
| T048 voice-only approvals | Hindi labels and typed per-fact approval UI exist. Student voice transport also exists. | Counsellor speech intake/readout, explicit voice confirmation, numeric correction and real persona evidence. |
| T055 guided portal navigation | Current source already contains synced navigation/product KG, navigate_steps and text recipes. | Authorized DOM discovery, current-screen bridge, semantic targets, highlights, transition readback and stale-version refusal. |
| T058 per-right admin groups | Stored roles plus a UI capability matrix exist. D135 gives every admin sync/shrink rights for now. | Product-defined groups/default rights, persisted effective permissions, server enforcement and matching checkbox UI. |

Authority and status reconciliation: child/ARCHITECTURE.md:57 identifies VC as API-first and apps/web as a local reference surface; :86 keeps B22 unmeasurable without the expert reference. Its older hypothesis that drafting is unimplemented (:59) is not the latest implementation evidence: D074, the isolated manifest and verdicts below supply the bounded later state. Child/TASKS.md and qa/QUEUE.md contain historical snapshots; the October 14 B prelaunch checkpoint below is more precise than the queue's earlier junction-blocker note.

## RP-APP-ACCEPT — finish T038's existing bounded acceptance first

**Owner:** application acceptance coordinator, with the retained independent B lineage or a protocol-authorized continuation. Status: **blocked on accounting/continuation admission**, not on a demonstrated new product defect. No runtime is launched by this plan.

**Implements:** draft/docs/plan.md:923-1212, C1-C4 and the seven cycle1 falsifiers; child/docs/DECISIONS.md:670 D074. Preserve B2/B3/B4/B5/B8/B10/B14/B21 and the observed-read, non-atomic publication limitation.

Live read-only `git worktree list --porcelain` located the draft checkout. `Get-FileHash -Algorithm SHA256` returned these exact current identities:

| Draft path | SHA256 |
|---|---|
| docs/plan.md | 78751C08FF0FAB458407CFFD19AE905DB5B97DC40CD99FEE547AC05FC60A3640 |
| packages/schemas/src/schemas.ts | 9ED93DDE0CCB545112482B0778218D935645FE1F80A57B5EE69E426B05563882 |
| apps/api/src/server.ts | 7B5EB8BB8F8B3C43013BAF8EED79B498DD541DAFF635F9579AE5E39328989F72 |
| apps/api/src/openapi.ts | 023F25837518C7AB26EA6E044B792ED4BAA99AFB25BF9D9C2851BDCE5FDCF813 |
| apps/api/tests/server.test.ts | 4A81A832F6893A7A5112FD9FBDFF41C6B9440F8E6E9881E86D8CA17E330C186A |
| qa/verdicts/t038-draft-core.cycle1-a.md | CAF2F2E6F5EC8DF66D99F38103697D3DDF75C844F80821865EC2747045BA1748 |
| qa/verdicts/t038-draft-core.cycle1.b.md | B9C960AAD050664BA1708C64FEBCFF3E998EC3D1323AE0EB8DDEFD0C1B941F9E |

These match the retained cycle1 content identity E4B1031F0AA40D9631D099203020B1E101F293F3C4A33A85104D47EF827C9BE4. That identity is not a Git commit. Hash confirmation does not rerun acceptance or seal the complete dependency closure.

**Retained checks:**

- draft/qa/verdicts/t038-draft-core.md:3-16: cycle0 A FAIL on Unicode NEL word segmentation. Its five mandatory falsifiers ran; green regression tests did not override the defect.
- draft/qa/verdicts/t038-draft-core.b.md:3-21: cycle0 B FAIL on uncited invalid expected values and timestamp/OpenAPI parity. Preserve both FAILs.
- draft/qa/verdicts/t038-draft-core.cycle1-a.md:5-32: scoped PASS, C1-C4 4/4, seven floors complete; historical API40/schema63 and declared typechecks green. No coalesced release or P2 claim.
- draft/qa/verdicts/t038-draft-core.cycle1.b.md:4-16: CONTINUE-NEEDED, Resume2of2 dispatched but no new runtime launched. Historical types/API40/schema63 were green; **0/7 complete floors**, one interrupted options mutation, full postclosure/native/layout/log assessment missing. Conservative historical bound 124.712 agent-min plus requested 20 exceeded 135; exact aggregate usage unavailable. The later checkpoint also charges its own coordinator tail. This is not a fresh 45/135 allowance.

**Executable next steps:**

1. Revalidate the above source/manifest/protocol identities and the same B checkpoint lineage. Read only B-owned accounting artifacts needed to tighten historical endpoints; preserve source, old failures, resourceRetry1, cycle1 and both spent resumes. Do not give B peer A's result or mutation outcomes as an oracle.
2. Establish a finite, policy-compatible budget/counter route before any launch. The pinned .9 protocol, not today's defaults, governs this retained unit. If tighter accounting or an already permitted bounded reset cannot admit the work, return the specific budget/resume gate to the coordinator. Umesh's general resume instruction is not evidence of a counter reset or policy exception.
3. Complete B's full applicable input/native/layout postidentity and preserved-log assessment. Reuse old command results only when that complete identity supports reuse; otherwise schedule only the justified reruns, without counting setup failures as product failures.
4. Complete seven independent GREEN -> intended assertion RED -> exact restore -> GREEN events in B-owned QA copies: 33 options; original grant/source authority; false/zero preservation; serialized requirementsVerified; paired capturedAt max128/inline bound; Unicode whitespace counter; valid-shape rejected-zero HTTP citation. The fifth paired and last two floor details are in draft/docs/plan.md:1011-1018 and :1136, and current cycle1 manifest/verdict records. Never mutate the frozen artifact for a checker experiment.
5. Record complete matching cycle1 B verdict and final identity/process/mutex closure. Both matching complete PASSes are required before bounded close-out. If admission cannot be established, retain BLOCKED acceptance with the exact unfinished proof; do not rename CONTINUE as PASS or product FAIL.

**Acceptance:** same frozen candidate, both complete independent verdicts, all C1-C4/floors, attributable commands/results, stable complete closure and no abandoned owned runtime. No new code repair is currently justified by the read-only findings.

## RP-APP-INTEGRATE — reconcile the accepted core into the resumed child

**Owner:** one API/schema integrator; independent final acceptance owner remains separate. Status: **open, depends on RP-APP-ACCEPT and concrete child transfer authority**. D074 names isolated-only edits and root-owned main integration; it is not blanket permission to replace child files or unpause D:/vc.

**Existing files/functions:** draft/packages/schemas/src/schemas.ts:369-508 (DRAFT_MAPPING_LIMITS, strict DraftMappingInputSchema/OutputSchema compositions); draft/apps/api/src/server.ts:286-487 (ROUTES applicationDraft run callback); draft/apps/api/src/openapi.ts:108 (OPENAPI_DOCUMENT route and components); draft/apps/api/tests/server.test.ts:1061 onward (12 inline draft oracles). Child has these four files, but no application-draft route or DraftMappingInput symbol was found there.

**Plan:** transport only the accepted four-file hunks into those child files in place after a reviewed reconciliation plan. Preserve existing student/admin/chat/voice/current schema work. `git diff --numstat 13207bd... -- <four paths>` showed all four child files have diverged: OpenAPI +646, server +273/-17, API tests +743/-5, shared schemas +1/-1. Draft's own patch is OpenAPI +37, server +208/-1, tests +786/-2, schemas +144. Whole-file replacement is therefore unsafe; the uncommitted draft must not be treated as a cherry-pickable feature commit. Keep its manifest/verdict history attributable rather than copying a checked-PASS stamp onto new bytes.

**Acceptance:** actual authenticated local HTTP with caller-supplied synthetic requirements -> exact mapped packet/gaps/report/citations; current client can consume the output; false/zero/null/absence preserved; no DB writes/provider/portal operations; invalid JWT/tenant/consent/source/retirement/fence/deadline controls survive integration. Timestamp grammar and Unicode cases remain green. Current source publication still describes observed rechecks, not atomic multidocument freshness or trusted consent issuance proof.

**Future commands, not run here:** from the relevant checkout, under the shared mutex, `pnpm -C packages/schemas typecheck`, `pnpm -C apps/api typecheck`, `pnpm -C apps/api exec tsx --test tests/server.test.ts tests/index.test.ts`, and the schemas test command. Resolve affected source/caller closure before final coalesced `pnpm -r typecheck`, `pnpm -r test`, `python contracts/verify_contracts.py`; use existing adapter narrowing for focused work. Do not assume old counts on the larger child base.

**Explicit full-P2 boundary:** draft API currently emits status draft, requirementsVerified:false, documents:[], actualPresent:false and match:false (server.ts:469-480; output schema:477-505). Real target/form/revision/fields/official requirements, actual document availability, portal fill/readback/screenshots, five portals >=90% field accuracy, zero unintended submissions and the 15-minute result remain unproved. Generic mapping acceptance can finish first without fabricating those inputs. B10 login/2FA/CAPTCHA/payment/declaration/submission boundaries stay human-owned.

## RP-EVAL — operationalize the existing B22 framework without an expert score

**Owner:** evaluation tooling owner. Status: **open; offline plumbing is not blocked by the absent rubric**. Independent expert measurement is blocked by expert inputs.

**Implements:** child/qa/contracts/counselling-engine.md:358-379. B22 >=90% per novice persona and B22-S's separate 60-question/two-human-judge gate must remain distinct.

**Existing files/functions:** packages/engine/evals/h2h.ts:299 parseReferenceRubric, :314 loadReferenceRubric, :361 gradeB22; report.ts:201 toB22Markdown; dataset.ts:15 parseDataset/:42 loadDataset for T009 cases; run-h2h.ts:147 runH2h; run-eval.ts:83 P1Args/:182 parseP1Args/:211 writeP1Report; existing h2h.test.ts, p1-runners.test.ts, real-bodies.test.ts. No new evaluator module is needed. Existing package.json:19 `eval:h2h` is the entrypoint to extend in place.

**Retained evidence:** qa/manifests/b22-harness.md:12 says checked-PASS c0, verdict d019c92, merged 8b5c49b; qa/verdicts/b22-harness.md:5-29 records 27/27 tests, source checks and own falsification. Current grader/renderer source exists. A source search found no non-test caller of gradeB22/loadReferenceRubric/toB22Markdown beyond their definitions. Current runH2h handles B22-S, not a runnable counsellor B22 session workflow. This is an integration gap, not an absent grader.

**Plan:** add an explicit counsellor-evaluation mode within existing run-h2h.ts/run-eval.ts, preserving current B22-S mode/defaults. Load stable T009 case IDs and externally supplied persona-walk artifacts; validate duplicate/missing IDs, provenance and complete case/persona coverage; bind reports to source/case/walk identities. Without an authenticated, approved reference artifact, call gradeB22 with absent rubric and render `NOT-YET-MEASURABLE`, score:null and no per-case scores. Track collection readiness and missing walks without presenting them as quality scores. Mock/synthetic mechanics must be labelled plumbing-only. Add no real provider calls or expert content.

**Acceptance:** a runnable offline command produces reproducible JSON/Markdown with no score when the rubric is absent/synthetic/partial; malformed input refuses; no missing walk silently becomes PASS; both personas are represented; B22-S output unchanged. Exact duplicate or unsafe output destinations must not overwrite retained evidence. Extend existing h2h.test.ts/p1-runners.test.ts/real-bodies.test.ts with command-to-artifact tests. Future focused command: `pnpm -C packages/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts`, plus declared engine typecheck, all under the shared mutex.

**Deferred measurement inputs:** Sapna's independently recorded case rubric, authorized anonymised walks by gaurav-pm and gaurav-bhaiya, and independent grading/calibration. Retained checker notes (verdict:23-28) flag rubric total as expert denominator, deterministic anyOf matching, forgeable author strings and truthy injected-grader returns. Do not silently treat a file claiming author sapna-expert as authenticated expert evidence or keyword hits as validated expert judgement. Resolve denominator/grader approval when the reference arrives; no expert score is needed to ship offline tooling. B22-S still needs independently authored answers/two human judges and A1/A3 companions; an LLM pre-screen cannot decide it.

## RP-FEEDBACK — T050 durable card feedback on current authority

**Owner:** one lifecycle/feedback DB+API owner. Status: **blocked on the accepted current lifecycle seam, then open for a fresh finite implementation plan**. Keep its source ownership separate from ongoing authority-guard work.

**Implements:** B2/B4/B15/B21/B23; child/docs/plan.md:718-719 retained compatible feedback plan; **D079 at docs/DECISIONS.md:748-754 answers policy: seven-day receipt validity, post-close use only by issuing authorized actor while original generation/purpose/privacy authority remains valid**. Older contract prose/plan notes that call this policy pending must be reconciled by the coordinator/checker; do not ask Umesh these answered choices again or edit contracts in this task.

**Existing files/functions:** engine/src/cards/graph.ts:87 buildLiveCardsGraph, :275 runLiveCards, :299 recordLiveCardFeedback; cards/schemas.ts:120 LiveCardsResultSchema; shared schemas.ts:232 FeedbackEventSchema; db/src/collections.ts:122 SessionDoc/:241 decisionsCollection and INDEX_PLAN; db/src/decisions.ts:98 recordRejectReasons (preserve its behavior; do not port an old replacement); db/src/erasure.ts:1498 ERASURE_PLAN/:1982 exportStudent; api/src/server.ts:295 CardFeedbackBodySchema/:529 feedback route/:1121 createTenantWiring; api/src/openapi.ts:241; existing db decisions/facts/consent/erasure tests, engine cards-graph.test.ts and API server.test.ts. New functions/types may be necessary within these existing files after explicit approval; no duplicate module or new collection is assumed.

**Observed prerequisite:** current SessionDoc has student/session and optional consent/start/end/scribe metadata, but no live generation field (:122-134). The inspected current DB/API source search did not find prepare/open/close or lifecycleIncarnation implementations. An ended scribe session is not B23 live-session authority. The separate T052/authority owner must expose an accepted exact lifecycle/generation seam before feedback can claim authority.

**Plan:** issue an opaque server receipt only for exact returned cards in an explicitly authenticated issuance path; keep ordinary read-only graph calls read-only. Store kind-discriminated receipt/feedback rows with top-level tenant/student binding in the existing decisions collection; do not refactor rejection auditing wholesale. Bind actor, purpose, grant/session generation, exact card content/citations/version and server issuance time. Accept an event ID once: identical replay returns the persisted winner; changed reuse conflicts; a fresh click has a fresh ID. Recheck original authority/fence/deadline before writes and acknowledgment; settle/compensate only the exact owned attempt and never delete a duplicate winner. Public export projects content but omits receipt authority/ownership tokens. Purge/readback must cover receipts and feedback.

**Acceptance:** actual offline JWT -> cards/receipt -> feedback -> raw storage -> API/export readback; wrong actor/tenant/student/session/card/content/receipt refuses with zero inappropriate writes; exact seven-day boundary; authorized post-close positive; erased/recreated session and changed grant negative; replay/concurrent CAS/late driver/owned cleanup/new winner survival; real erasure residue zero. Update the API/OpenAPI from 503 only when persistence succeeds. Semantic mutants must reach outcome assertions. No model training/personalization completion follows merely from collecting feedback.

## RP-CARDS-UI — remaining counsellor workspace and cards

**Owner:** local reference UI owner after an explicit client-surface plan; Pathlynks owns production client integration. Status: **open**, depends on current cards acceptance and RP-FEEDBACK for durable thumbs-up/down.

**Implements:** ARCHITECTURE.md:14-16/:57; B1/B2/B17/B18/B19/B21. Existing engine nodes.ts:149 retrieveKnowledge/:191 planCards/:229 semanticVerify/:283 selectCards, graph.ts:287 buildPreBriefFor and API server.ts:505 cards/:531 feedback already supply backend seams; api/index.ts:1041 supplies cards wiring.

**Existing UI edit targets:** ApprovalScreen.tsx:150 ApprovalScreen/:227 Body/:330 PendingForm; NewSessionForm.tsx:68 NewSessionForm; server/contracts.ts:53 ApprovalViewSchema and runtime.ts:25 WebRuntime; existing app/page.tsx, globals.css, labels.ts, tests/ui.test.tsx/new-session-ui.test.tsx/api.test.ts and demo/browser-evidence.ts. Proposed bounded local panel can live inside existing ApprovalScreen/Body with explicit session props and authenticated API transport. The current demo/live runtime calls engine approval functions directly (runtime.ts:36-50; approval-service.ts:78-91); it is not a production JWT bridge. Do not expose it publicly or infer an authenticated workspace from a demo.

**Plan:** reviewed existing-file reference panel: prebrief, recent-window transcript input/stream seam, <=3 verified cited cards, quiet mode, relevant/known/do-not-ask suppression, honest unavailable/crisis states, receipt-backed feedback status and a separate selective student-share action. Preserve fact approval form and canonical edit provenance. The current child has no LiveCardsPanel or cards UI route; if the surface cannot fit these existing components without duplicating responsibilities, return the exact proposed path for new-file authority before creating it. Old T010 UI restoration is not implied by the T049 twelve-path source authorization.

**Acceptance:** checker-observed local browser -> authenticated API -> exact rendered citations/card IDs -> durable feedback readback; no fake optimistic success; max3/quiet/crisis/no-consent/fence/changed-session controls; default no unsolicited student sharing; all changed-flow persona walks and every scenario row recorded pass/fail/skip. B17 high findings block PASS; B19 requires >=50 rows, not an invented green count. Run affected existing UI/API tests, production Next build and actual built-browser walk. apps/web/AGENTS.md requires reading the installed Next guides before implementation.

## RP-VOICE — counsellor Hindi voice-only approvals

**Owner:** speech interaction owner, with explicit handoff to the approval/backend owner. Status: **open; actual speech/provider authority and production host integration are external inputs**.

**Implements:** B17 gaurav-bhaiya (contract:282), D078 Hindi prerequisite (DECISIONS.md:740-746), T048. Student voice/crisis fixes T060/T061 do not complete counsellor approval.

**Existing files/functions:** ApprovalScreen.tsx:107 editedValue/:129 buildRejectDecision/:330 PendingForm/:369 send; labels.ts dictionary; NewSessionForm.tsx:68; server/contracts.ts:29 DecisionRequestSchema; approval-service.ts:78 submitDecision; existing UI tests/demo browser evidence. Existing student-only seams are api/voice.ts:193 VOICE_ROUTES and providers/live.ts:947 translateGeminiMessage; widget/voice.js:88 browserAudio/:136 create. They provide transport experience, not counsellor identity/approval authority. No dedicated counsellor STT/TTS command adapter was found in the inspected reference UI/providers inventory.

**Plan:** add the bounded speech state and command interpretation inside the existing ApprovalScreen/PendingForm, routing a proposed fact/summary decision through the same validation and submit path. Audible Hindi review must read the exact proposed value/action; require a distinct explicit confirmation before any approval POST. Dictation cannot directly mutate storage. Preserve editedValue scalar/type rules and canonical actor/time provenance; ambiguous numbers/dates/units require audible clarification/readback. Bind speech to the current thread/version and cancel stale listeners/readout on reload, navigation or fence. Choose/approve a counsellor-appropriate speech backend and consent boundary before sending audio; the student token path cannot be reused as counsellor authority.

**Acceptance:** real mic -> Hindi speech -> reject/edit/summary decision -> audible exact review -> separate confirm -> one approval POST -> saved-value readback, without typing. Cover misheard 15/50 and units/dates, correction/cancel/noise/replayed confirmation, no permission/device/offline/provider error, cross-thread/tenant and fence races. A mock speech test proves plumbing only; actual audio plus independent unaided persona browser evidence is required for voice-only completion. Avatar remains separate P3 scope. If a speech SDK/standalone module is required, enumerate its exact missing path and seek new-file authority first.

## RP-PORTAL — T055 guided discovery/navigation, after the application core

**Owner:** portal structure/API owner plus client browser-bridge owner, with disjoint edit windows. Status: **deferred by Umesh's sequence; pilot coverage/client access and bridge ownership remain inputs**. D079 selects Pathlynks as first pilot; do not reopen that choice or read its credentials in this task.

**Implements:** child/docs/plan.md:957-969 and B10/B13/B15/B21; existing admin-control contract VA9a/VA10/VA11/VA14. Existing catalogue-only behavior is already specified; changing it to action-capable behavior needs an explicit plan/authority boundary, not a quiet expansion of VA14.

**Existing files/functions:** engine/src/ingest/types.ts:39 NavRoute/:54 NavCatalogue/:73 KgSource/:83 ProductTool/:105 FrontendKg; ingest/routes.ts:62 parseNextAppRoutes/:335 buildFrontendKg/:377 joinProductKg; tools/navigate.ts:536 navigateSteps (explicitly TEXT ONLY, :10); api/admin-routes.ts:1320 createNavCatalogueLoader (60-second cache, :1317), :1161 createLivePathlynksPort, :1225 createLiveVidyseaPort; api/index.ts:136 createQuestVoiceTools; engine/student/graph.ts:1639 readNavCatalogue/:1661 navigate tool; db/admin-store.ts:267 createAdminStore/source_artifacts; widget/src/vc-widget.js:370 mount/:1086 init. Existing tests include engine navigate.test.ts, ingest tests, API admin-sync.test.ts and widget request/config/hosting tests.

**Plan:** reuse source version/provenance and structural KG, extending existing types/parser/store only after plan approval. For one agreed owned/local role/route/flow inventory, record sanitized DOM roles/names/targets, screenshots when needed, transition evidence, role restrictions and unknown coverage. Keep structural knowledge free of student records. An opt-in bridge in existing widget mount/init may observe current origin/route/revision/semantic targets and execute only authorized navigation/highlights; use explicit host integration with Pathlynks. Current code has no observed host-screen/highlight/action bridge. Backend text recipes and synced route lists cannot prove current-screen accessibility or transition success.

**Acceptance:** discovery -> versioned structural artifact -> fresh authorized student data -> bridge screen validation -> approved navigation/highlight -> actual transition readback/explanation. Positive, denied role, wrong origin/tenant/student, stale revision, changed/missing/ambiguous target and locked-route flows; stale cache cannot authorize action. Stop/re-explore instead of guessing. Hidden DB schema cannot be inferred from screenshots. Login/2FA/CAPTCHA/payment/declaration/submission boundaries remain human-owned. Full T038 fill/readback is still a separate outcome.

**New-file/input boundary:** no portal-filler/extension/SDK module exists in the inspected source inventory. Prefer the existing ingest/navigation/widget files for the bounded pilot; a standalone extension or separate discovery service needs exact path authority. Actual host changes lie outside this checkout's current task authority. Need pilot URL/environment, consenting synthetic/test identity, role/route coverage and a named host developer; never substitute credential references for authorization or capability evidence.

## RP-ADMIN — T058 per-right permissions by admin group

**Owner:** one admin authorization/store owner, then admin console UI owner. Status: **blocked on the finite rights/group semantics and corresponding checker-owned spec reconciliation**; current D135 behavior remains the baseline.

**Implements:** D135 at docs/DECISIONS.md:1266-1272 and T058. Current qa/contracts/vc-admin-control.md:33-42 VA5/VA6 fixes role rank and audit behavior; group rights must not silently weaken those checks. No contract or enforcement change is authorized by this report.

**Existing files/functions:** db/admin-store.ts:69 AdminUserDoc/:78 AdminUserSummary/:235 AdminStore/:267 createAdminStore users create/setRole; api/admin-routes.ts:240 withAdminRoutes/:334-357 stored-user lookup and rank guard/:446 buildRoutes/:488 create admin/:503 set role/:643 source sync acceptShrink; admin-auth.ts:125 signAdminToken/:143 token verification output; web/admin/_lib/permissions.ts:6 Capability/:10 can/:19 canSeeNav; _components/AdminsView.tsx:16 CreateAdminForm/:55 AdminsView; _lib/types.ts/client.ts/session.tsx and existing admin page; tests admin-routes/admin-auth/admin-sync/admin-store/admin-views/admin-client/admin-session-routes and admin-walk.ts.

**Plan:** first present a finite route/action -> right -> default group matrix, including sync versus acceptShrink, secret access and admin management. [ASSUMPTION, proposal only] retain existing three roles as initial groups to minimize migration, protect super-admin recovery and keep viewer write-denial; named arbitrary groups/overrides are not assumed. Umesh must settle special-service default rights, custom group scope, membership/override precedence and who may grant rights. Then extend the existing store data model and server guard in place; read current effective rights from trusted storage rather than trusting stale JWT/body claims. Mirror the server result in checkbox UI and navigation. Do not create a second auth system or silently choose a new collection/migration policy.

**Acceptance:** complete route x effective-right matrix with zero writes on denied operations, old-token behavior after permission change, disabled account refusal, self-escalation/last-owner protection, exactly one raw-free audit record per write outcome, D135 migration/default parity, API-forced denial even if UI is bypassed, checkbox persistence/readback/reload and three-role plus changed-group browser walks. Existing admin-sync tests must preserve the accepted admin acceptShrink positive until an explicitly approved replacement policy takes effect. New source modules are unnecessary for the bounded design; new persistence/contract semantics remain a reviewed gate.

## Ownership, sequence and shared-file serialization

These are proposed responsibility groups, not dispatched agents. This task launched none.

| Group | First deliverable | Dependencies / shared targets |
|---|---|---|
| Application acceptance | Admitted B continuation and complete bounded verdict | Frozen isolated source; no source edits; current budget/resume gate first |
| Application integration | Four accepted hunks reconciled into child, fresh current-base evidence | After complete acceptance and concrete child-transfer authority; sole writer of shared schemas/API/OpenAPI/server tests during its window |
| Evaluation | Runnable no-rubric offline B22 report mode | After application priority milestone; engine/evals only, independently review/test; expert measurement waits on reference |
| Lifecycle/feedback | Accepted lifecycle interface, then durable receipts/events | Coordinate with existing authority-guard/T052 owner; no simultaneous writes to db collections/facts/erasure or shared API |
| Counsellor UI/speech | Existing-file cards panel, then explicit voice confirmation | Auth transport/cards/feedback handoffs; UI and speech share ApprovalScreen/labels/tests, so serialize them |
| Portal | Finite pilot inventory and host bridge contract | Later; reuse existing KG/navigation/widget; requires host developer and current-screen evidence |
| Admin rights | Concrete rights/default matrix, then server enforcement and console checkboxes | Product semantics first; separate security scope; serialized admin store/routes/UI windows |

The coordinator may prepare independent plans while a group is blocked, but must not treat this report as a product-source GO. For each later substantive unit, record exact existing file/function targets before edits, obtain the installed maker/checker plan approval, freeze at feature-ready, run the required fresh independent source/acceptance checks, and retain issue/cycle attribution. Re-read installed policy only at an allowed boundary; never silently repin an in-flight unit. Use D:/vc/qa/.delivery as the established registry, without resuming root product/old queues. Keep source freshness and usage evidence separate from claimed cache savings.

## Remaining inputs and concrete release limits

1. **First blocking input:** a lawful T038 B budget/resume route and complete final proof. No permission question is needed merely to inspect its accounting; no new allowance is inferred.
2. **Before integration:** exact child transfer scope and current source-owner handoff, with retained isolated-only D074 authority preserved. This task supplies a plan, not a transfer or commit.
3. **Feedback:** accepted B23 lifecycle/generation/source authority seam; seven-day/post-close policy is already answered by D079. Resolve stale checker contract wording through its owner rather than guessing.
4. **Evaluation measurement:** independently supplied expert rubric/walks/judges and agreed denominator/calibration. Framework work can finish without them and must report the missing inputs explicitly.
5. **Counsellor surfaces:** explicit local-versus-host UI ownership and authenticated transport; speech backend/audio-use authority for actual Hindi voice completion. Student voice authority is insufficient.
6. **Portal later:** exact Pathlynks pilot environment/coverage/client bridge owner; target-specific T038 form/requirements/review artifact and full real-portal acceptance remain separate.
7. **Admin:** exact group/right/default/override semantics and approved spec reconciliation. D135's existing broad admin sync/shrink rule remains in force meanwhile.

This report does not close T038, T048, T050, T055, T058, the existing T052 authority repair, crisis recipient delivery, real model efficacy, B18 destination relevance, client integration, expert quality or release readiness. Retained green tests/verdicts are attributed historical evidence, not tests run today. Final release still needs its actual coalesced checks, applicable scenario/persona/browser proof and separate deployment/live evidence; no push or production permission is inferred.

## Inspection record and limits

Read-only operations used: `git status --short`, `git worktree list --porcelain`, scoped `git diff --numstat`, focused `rg`/`rg --files`, numbered `Get-Content` ranges, and SHA256 reads for the isolated identities above. Final reread confirmed the four isolated product/test hashes, manifest hash and both current cycle1 verdict hashes still match the table. Referenced focused test paths were checked for existence; they were not executed. No .env values or secrets were opened. No current test/typecheck/validator/browser/runtime command was executed. A legacy T010 `git ls-files` query was refused by Git's ownership check; no safe.directory configuration was changed, and the plan's current UI absence finding uses the readable child inventory instead.

The brain INDEX and plan-writing recipe were consulted, along with the installed engineering architecture skill. The SSE routing skill's delegation instruction was not executed because the explicit handoff forbids nested delegation; this is a planning report, not an independent specialist verdict. The only newly written artifact is this authorized QA report. Contract/history/task/manifest/enforcement files and unrelated work were not edited; the bounded no-commit instruction takes precedence over a normal end-of-session commit ritual.

## Coordinator execution update — 2026-11-11

This appended section records subsequent execution; the independent inventory above remains historical.

- Restored17 tracked schemas files from completion HEAD; schemas129/129 passed. Offline dependency repair used the existing lockfile; no lockfile change.
- T063 offline B22 CLI is independently checked-PASS:126/126 affected tests, all three engine type projects, six isolated falsifiers and actual JSON/Markdown consumer/race/ancestry checks. qa/verdicts/evaluation-offline-20261111.md. Existing113-case baseline has0/113 walks for each of two personas;226 gaps, score null, NOT-YET-MEASURABLE. No expert reference, independent real grader or quality/release claim.
- T062 seven-file privacy mitigation: builder140/140; B independent PASS; A complete technical evidence but first disposition BLOCKED on manifest formatting. Both metadata lints pass; A revalidated unchanged source/execution identity and issued PASS within the original workflow. T062 is checked-PASS for the smaller guard. No code change from the review; P1 export marker and P2 post-summary fact window stay explicitly retained.
- T038 draft acceptance/integration remains gated as recorded in qa/evidence/draft-admission-20261111.md. Original source/historical checks preserved. Revised selective plan corrects missing ConsentSchema/FactSchema imports. Portal work remains deferred by Umesh.
- No full suite, push, production deployment or production writes in this completion pass. Root checkout remains protected.
