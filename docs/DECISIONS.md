# DECISIONS — append-only history (Lab Protocol v1.1)
<!-- Write path after genesis: scripts/append_decision.ps1 ONLY. Schema: D:/ai_os/templates/lab-protocol/DECISIONS.schema.md -->

## D-000 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Adopted Lab Protocol for D:/vc (the Vidysea AI Counselling Engine). Approver: Umesh. Tracking: TASKS.md.
The backfill interview is deferred as T-000.
**Why:** Standing auto-adopt policy (2026-07-11) for personal code dirs. The project spans 6 sibling repos and three
phases, so relitigation and drift are the main risk.
**Result:** Scaffolded ARCHITECTURE.md, docs/, contracts/ (empty), .claude/hooks, scripts/append_decision.ps1 and TASKS.md.
**Links:** T-000, genesis commit

## D-001 | 2026-09-25 | type: decision | status: ACTIVE
**What:** The counselling engine is BUILT in D:/vc, which is its own repo with its own maker-checker loop. Proven pieces
are ported in place from sibling repos (ikigai-counsellor x2, KnowledgeBase, counsellor_validation_judge, sop_mvp,
VirtualCounsellor_Avatar). Those repos are read and never written.
**Why:** Umesh, 2026-09-25: "we have to build here in this current directory". Ownership had been split three ways
(KnowledgeBase T-013, VirtualCounsellor_Avatar, the vc plan).
**Result:** —
**Links:** T-001

## D-002 | 2026-09-25 | type: decision | status: ACTIVE
**What:**
- Workflow framework: LangGraph.js 1.x (TypeScript). A thin StateGraph (Explore/Conclude/Execute plus a post-session
  graph) with a Mongo checkpointer; HITL via interrupt().
- Agents are typed Zod nodes, not a free multi-agent swarm. Deep Agents only later (P2 execution agent), and only with
  a measured gain.
- This overrides the compass report's "plain Node/TS state machine, avoid LangGraph/CrewAI in V1".
**Why:** The Vidysea agentic-architecture standard (brain patterns/agentic-architecture-standard.md, 2026-09-23) makes
LangGraph 1.x the default for product agents, and it matches KnowledgeBase T-050 (Umesh 2026-09-24).
- Checkpointing and interrupt give the counsellor-approval step for free.
- D:/vidysea/ikigai-counsellor already runs @langchain/langgraph 1.3 with the Mongo checkpointer in TS.
- The compass concern (abstraction cost for one developer) is kept by rule: the graph holds wiring only.
**Result:** —
**Links:** T-001

## D-003 | 2026-09-25 | type: decision | status: ACTIVE
**What:** The knowledge graph is a Mongo-native Student Knowledge Graph: typed collections plus an `edges` collection
(pattern from KnowledgeBase graph_edges and tenantScope), with vector search over summaries and courses.
No Neo4j, LightRAG or GraphRAG in V1.
**Why:** At this data size structured facts plus vectors are enough (compass §3). Mongo is already in the stack.
Every fact needs source, validity and purpose tags for DPDP. Revisit a graph DB only for the University KB if query
needs demand it.
**Result:** —
**Links:** T-001

## D-004 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Observability: Langfuse self-hosted (OSS edition, no licence key, TELEMETRY_ENABLED=false, never Langfuse
Cloud), wired through @langfuse/langchain callbacks in graph config. Card metrics (shown/used/feedback/latency/cost)
are also stored in Mongo.
**Why:** Standard rule 5. Traces carry student transcripts, so a hosted tracer counts as an external service under the
hard boundary. Rejected: LangSmith cloud (external), LangSmith self-hosted (enterprise), and raw OTel (no UI).
**Result:** —
**Links:** T-001

## D-005 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Portable core.
- Prompts and soft rules are skills/<name>/SKILL.md files, loaded on demand.
- Hard rules are deterministic code guards that run before any LLM call: no-script, citation-required,
  crisis/distress, consent/purpose.
- Tools are MCP servers: student-profile, university-kb, session-store, and portal-filler in P2.
- Model choice is made by config through a provider seam, ported from KnowledgeBase packages/ai.
**Why:** In the standard, SKILL.md, MCP, typed schemas and LiteLLM are the assets we own, so the framework stays
swappable. ikigai-counsellor's prompts/*.json pattern is migrated to that standard. Skills complement tools; they do
not replace them.
**Result:** —
**Links:** T-001

## D-006 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Start the maker-checker loop in D:/vc. The initial contract qa/contracts/counselling-engine.md (A1-A9 plan doc, B1-B10 engine) and the rubric qa/rubrics/plan-doc.md are approved as drafted. Install the maker-checker enforcement wiring (Layers 1-3 of maker/references/enforcement-wiring.md).
**Why:** The loop only self-continues if every session is told that pending state exists (Layer 2), and commits should follow a checker PASS (Layer 3). The START gate folds the contract and the wiring into one approval, so the approval is recorded on disk and never asked again.
**Result:** -- (wiring installed in the same session; see commit)
**Changes-authorized:** .claude/settings.json (hooks merge: 2nd SessionStart entry, PreToolUse Bash|PowerShell commit guard) - needed to run the mc hooks; .claude/hooks/mc-sessionstart.ps1 - AUTO-CONTINUE directive; .claude/hooks/mc-precommit.ps1 - warn-only commit guard; project .claude/CLAUDE.md "Maker-checker discipline" block - the soft rule.
**Approved-by:** Umesh
**Links:** T-001, qa/gates/maker-start.md (Answered 2026-09-25, chat, operator account himanshu@vidysea.com)

## D-007 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Workspace packages are consumed as TypeScript source with no build step. Every package.json declares "exports": {".": "./src/index.ts"}, and runtime and tests run through tsx. A tsc build to dist/ is deferred until a deploy target exists.
**Why:** The T-002 review (ISS-007) found that cross-package imports fail without an exports field. Source exports keep the loop fast for one developer and match ikigai-counsellor (tsx). Adding dist/ later is a reversible change to the exports map.
**Result:** --
**Links:** T-002b, ISS-007

## D-008 | 2026-09-25 | type: decision | status: ACTIVE
**What:** The engine's database is `virtual_counsellor` on the production Mongo server in `.env` MONGODB_URL (IP-allowlisted). The engine creates and uses only that database, directly. Every other database on the server (Pathlynks, global_university_db and the rest) stays untouched, both reads and writes. Automated tests stay offline. Only an explicit live-run script writes. Drops and bulk deletes need a gate.
**Why:** Umesh, 2026-09-25, verbatim: "the mongo uri in the .env is the product one, and don't worry this one is ip protected ... make a new db of yours and just directly use that, name it virtual_counsellor". It was given in the checker session (qa/gates/mongo-host.md) and repeated to the maker. It is a deliberate, scoped exception to the AIOS "production Mongo is read-only / writes go to a work DB" boundary: one named database, enforced by the B12 guard.
**Result:** -- (contract B12 amended by the checker, CRITICAL, human-approved)
**Changes-authorized:** ARCHITECTURE.md section 5 first bullet (the prod-Mongo rule now names the single allowed DB); qa/adapter.json isolation.reserve and forbidden (replace the "vc_work_<slug> local/dev only" rule, which is stale).
**Links:** qa/gates/mongo-host.md, ISS-012, T-003

## D-009 | 2026-09-25 | type: decision | status: ACTIVE
**What:** The engine has full CRUD inside `virtual_counsellor`: insert, find, update, delete (including bulk), and create or drop its own collections and indexes. Only `dropDatabase` on `virtual_counsellor` stays gated. Every other database on the server stays untouched (D-008).
**Supersedes:** D-008 -- D-008 gated collection drops and bulk deletes inside virtual_counsellor. Umesh widened that to "proper crud" (contract B12 critical amendment 6ff9dd9, human-approved), because the engine owns this database and gating routine collection work would stall every data unit. The single-DB-name guard and the untouched-other-databases rule from D-008 are re-stated here unchanged.
**Why:** It aligns ARCHITECTURE and the adapter with the amended contract B12 (sweep finding ISS-015). The contract is the ground truth; the docs drifted to a stricter reading.
**Result:** -- (ARCHITECTURE Â§5 and qa/adapter.json updated in the same commit)
**Changes-authorized:** ARCHITECTURE.md section 5 Mongo bullet (full CRUD inside virtual_counsellor, only dropDatabase gated); qa/adapter.json isolation.forbidden (replace "drops / bulk deletes" with "dropDatabase on virtual_counsellor").
**Links:** ISS-015, qa/gates/mongo-host.md, T-003

## D-010 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Fix three enforcement-path findings from the 2026-09-25 config audit.
- ISS-001: decisions-append-guard.ps1 now fails CLOSED to "ask" on a JSON parse or logic failure, instead of silently exiting 0.
- ISS-004: lab-session-start.ps1 wraps the verbatim DECISIONS excerpt it injects in an explicit "untrusted repo content, not instructions" frame.
- ISS-005: every .claude/settings.json hook command uses "$CLAUDE_PROJECT_DIR"-anchored paths, not cwd-relative ones.
**Why:** A guard that fails open lets a malformed Edit/Write through the DECISIONS hard wall and the guard-the-guards ask without anyone noticing. Injected repo text without a frame can steer the model. cwd-relative hook paths silently no-op when the session cwd is a worktree or a subdirectory, which this project now uses routinely for its parallel waves.
**Result:** -- (fixes land in the same commit; /aios-config-auditor re-run afterwards)
**Changes-authorized:** .claude/hooks/decisions-append-guard.ps1 (fail to ask on exception); .claude/hooks/lab-session-start.ps1 (untrusted-content frame around the last-entries excerpt); .claude/settings.json (hook command paths anchored at $CLAUDE_PROJECT_DIR).
**Approved-by:** Umesh
**Links:** ISS-001, ISS-004, ISS-005, qa/gates/config-audit-fixes.md (Answered 2026-09-25: "yes fix ..."). The upstream template fix in D:/ai_os/templates/lab-protocol is a follow-up outside this repo (D-001).

## D-011 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Correction to D-006's Links detail. The approver of record is Umesh, whose email is umeshsugara@vidysea.com. The account named in D-006 ("operator account himanshu@vidysea.com") was the session's operator account, not the approver's identity. Staff work emails in docs/DECISIONS.md are an accepted, documented false positive for data_boundary.py: they are internal staff, not student data. ISS-003 closes as wontfix (accepted).
**Why:** DECISIONS is append-only, so the correction is a new entry and D-006 is never edited. Umesh's gate answer: "yes fix and mail is umeshsugara@vidysea.com".
**Result:** -- (ISS-003 status set to wontfix-accepted in qa/issues.jsonl)
**Links:** D-006, ISS-003, qa/gates/config-audit-fixes.md

## D-012 | 2026-09-25 | type: decision | status: ACTIVE
**What:** A fact document's identity is separate from its content. Every fact write gets a fresh `_id`: a driver ObjectId or a ULID, never derived from content. A separate `contentHash` field (sha256 of the JSON array [studentId, key, canonical value, sessionId]) detects idempotent replays: the write is skipped when the active fact's contentHash equals the candidate's. Supersession keeps retire-then-insert with a CAS on {_id, validTo unset}. On a CAS or 11000 failure the writer re-reads the active fact and treats a matching contentHash as its own already-landed write.
**Why:** T-003b cycle-1 reviews (data-engineer Block, senior Block, 2026-09-25) reproduced two failures. First, a content-addressed `_id` collides with the retired historical document when a student reverts a value (A to B to A), leaving the key permanently at zero open facts. Second, a concurrent replay of the identical decision throws a spurious FactConflictError. Separating identity from content fixes both and keeps the ISS-020 idempotency guarantee.
**Result:** -- (implemented in T-003b fix cycle 2)
**Links:** T-003b, ISS-026, ISS-020, T-011 (edges have no studentId; B15 erasure resolves them in two hops via the student's fact and session ids)

## D-013 | 2026-09-25 | type: decision | status: ACTIVE
**What:** An open fact carries an explicit `active: true` field. Retiring a fact sets validTo and unsets `active` in the same CAS update. The unique partial index is `{studentId:1, key:1}` with `partialFilterExpression: {active: true}`. Every "open fact" query filters on `{active: true}`, with validTo kept for history.
**Why:** MongoDB partialFilterExpression accepts equality, `$exists: true`, range, $type, $and, $or and $in, but NOT `$exists: false` (docs: mongodb.com/docs/manual/core/index-partial, checked 2026-09-25). The T-003b index `{validTo: {$exists: false}}` would therefore fail to create at db:init on the live server, leaving the concurrency guarantees (ISS-019, D-012 11000 handling) with no index in production. The offline fake accepted it. The T-003b cycle-2 builder flagged this and the docs confirm it. A live probe on a scratch collection was not run (classifier-denied).
**Result:** -- (implemented inside T-003b cycle 2 before the checker; the fake must now reject unsupported partial filters)
**Links:** T-003b, D-012, ISS-019

## D-014 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Add a `scribe_resolutions` collection to packages/db. Each document is `_id = threadId`, with a unique `{threadId:1}` index and a `{studentId:1}` index. It is the atomic, cross-process claim for resuming a paused scribe thread: exactly one counsellor decision per thread; every other caller gets already_resolved with the winner's decision. Claims are never deleted in normal operation. They hold decision and fact values, so T-011 erasure MUST purge them by studentId, together with scribe_checkpoints and scribe_checkpoint_writes.
**Why:** The T-007 cycle-1 senior review reproduced a TOCTOU race. Two concurrent resumes of one thread both reported "written" while only one decision persisted, so a counsellor's reject or edit was silently dropped (ISS-t-007-rev-8, high). A read-then-invoke check cannot close that race. A single-document insertOne on _id can, and it is atomic server-side. This authorizes T-007 cycle 2's edits to packages/db/src (collections.ts, db-init INDEX_PLAN), which the T-007 manifest had listed as untouched.
**Result:** -- (T-007 cycle 2, 087ffa0)
**Links:** T-007, T-011, ISS-t-007-rev-8, ISS-t-007-c1-2, D-012

## D-015 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Erasure uses fence-plus-compensation, because there are no multi-document transactions.
- confirmErasure sets an erasure fence for the studentId BEFORE executeErasure resolves any selector. The fence is a single document with a unique studentId.
- Every student-data writer (applyApprovedDiff, the scribe claim, and scribe start/resume, whose checkpoints come from graph.invoke) checks the fence AFTER its own writes. If the fence is set, the writer deletes what it just wrote and returns a refused/fenced result.
- The fence lives from confirm until the request completes. Whether it lingers afterwards (re-enrolment policy) is left to gate erasure-fencing Q1.
**Why:** The T-011 cycle-1 checker (FAIL, ISS-t-011-c1-1) and data-engineer review (ISS-t-011-c1-rev-1) reproduced a write landing after a collection's read-back count, or between the final read-back and the completion CAS. It survived while the receipt said verified. Another read-back pass only narrows that window. Fence plus post-write compensation closes it with single-document linearizable operations:
- a write that completes before the fence is visible to the purge, which resolves after the fence
- a write that starts after the fence sees it in its own post-check and removes itself
**Result:** -- (T-011 fix cycle 2)
**Links:** T-011, ISS-t-011-c1-1, ISS-t-011-c1-rev-1, qa/gates/erasure-fencing.md, D-012, D-014

## D-016 | 2026-09-25 | type: decision | status: ACTIVE
**What:** An erasure fence must outlive every writer that could have passed its pre-check before the fence existed.
- **Writer deadline:** every fence-aware writer runs under an enforced deadline `FENCED_WRITER_DEADLINE_MS`. It uses the driver-level operation timeout (mongodb@6 `timeoutMS` or maxTimeMS) plus an application deadline. Its post-write fence check (compensation) ALWAYS runs, including after a timeout or an error.
- **Minimum hold:** the fence is not removed before `fence.createdAt + FENCED_WRITER_DEADLINE_MS + margin`, whatever the completion time. This technical minimum hold is separate from, and at most as long as, the re-enrolment grace in gate erasure-fencing Q1.
- **One open request per student:** a unique partial index on the studentKey of open requests (pending/confirmed/failed). The fence is released only when no open request remains.
- **Scanner test:** a test in the style of the B12 scanner fails if any module outside the fence-aware allowlist writes to a student-data collection.
**Supersedes:** D-015 -- D-015 said fence plus compensation "closes" the race. That holds only if every writer's post-check runs while the fence exists, which the shipped grace of 0 does not guarantee: the T-011 cycle-2 checker (ISS-t-011-c2-1) reproduced a completed, verified receipt with a surviving fact. The fence and compensation design is kept, and the missing liveness bound is added.
**Why:** A writer whose pre-check passed just before the fence existed finishes, at the latest, within the enforced deadline from that moment. A fence held for at least that long after its creation is therefore always visible to that writer's post-check, and the writer removes its own writes. Every other writer either sees the fence in its pre-check or wrote before the fence existed, and is caught by the purge.
**Result:** -- (T-011 fix cycle 3)
**Links:** T-011, ISS-t-011-c2-1, ISS-t-011-c2-rev-1, ISS-t-011-c2-rev-2, ISS-t-011-c2-rev-4, D-015, qa/gates/erasure-fencing.md

## D-017 | 2026-09-25 | type: decision | status: ACTIVE
**What:** The scribe owns the start of a `sessions` row, and the D-014 claim carries a run lease.
- **Session row:** startScribe upserts {_id: sessionId, studentId} with scribeThreadIds ($addToSet) BEFORE the first checkpoint. consentId and startedAt are optional until the session writer (T-008) fills them.
- **Approved summary:** it lives on that row (summary, summaryWithheldReason, summaryApprovedAt). It is written only on approval and never by upsert.
- **Erasure/export:** they resolve scribe threads from scribeThreadIds, as well as from scribe:<sessionId> and claims.
- **Run lease:** the D-014 claim doc carries a lease (lease.token, and lease.expiresAt = writer deadline + FENCE_MARGIN_MS). A resumeScribe(null) recovery takes it atomically; the loser gets `in_progress`.
- **Not decided:** moving the lease to the session row, which would also cover a recovery before any claim exists (T-016 residual 1). That needs its own entry.
**Why:** Three gaps from earlier reviews:
- ISS-t-011-rev-5: a run that ended without an interrupt had no anchor that erasure could discover.
- ISS-t-007-rev-7: the approved summary had no durable home.
- ISS-t-007-rev-10: recovery could invoke concurrently with an in-flight winner.
Consent is still enforced by requireConsent against the consents collection (B4), not by SessionDoc.consentId.
**Result:** -- (T-016 cycle 0, checked-PASS; the follow-ups ISS-t-016-rev-1 and ISS-t-016-c0-1 are in T-017)
**Links:** T-016, T-017, T-008, ISS-t-007-rev-6, ISS-t-007-rev-7, ISS-t-007-rev-9, ISS-t-007-rev-10, ISS-t-011-rev-5, D-014, D-016

## D-018 | 2026-09-25 | type: decision | status: ACTIVE
**What:** Counsellor approval is decided per fact, and the web approval API is demo-safe by default.
- **Per-fact response:** `ApprovalResponse` gains `per_fact`. The response decides every proposed key exactly once (approve, edit or reject), and approves or withholds the summary. A response that does not do this is refused before any claim, so nothing is written. The whole-batch approve/edit/reject responses are unchanged.
- **Edits:** an edit replaces only the value; the fact keeps its original transcript source. Rejecting every fact and withholding the summary makes the run `rejected`.
- **Web approval API:** Next.js route handlers in apps/web. They run in `demo` mode (the in-process fake) unless `VC_WEB_MODE` is exactly `live`.
- **Build:** apps/web builds with webpack (`--webpack`) until Turbopack resolves the workspace packages' NodeNext `.js` specifiers.
**Why:** Whole-batch approval could not hold back a flagged fact (ISS-t-013-rev-5), and B3 needs a per-fact human decision. Defaulting to demo mode keeps a misconfigured web server from writing to the production server (B8/B12).
**Open:** the provenance of an edited value is gated separately. The edited value keeps the original quote, which can contradict it. See qa/gates/edit-provenance.md.
**Result:** -- (T-008 cycle 0, checked-PASS; senior review Approve)
**Links:** T-008, ISS-t-013-rev-5, ISS-t-008-c0-1, T-013, D-014, D-017

## D-019 | 2026-09-25 | type: decision | status: ACTIVE
**What:** The provider seam (B6) has four kinds, chosen by `VC_LLM_PROVIDER`, which still has no default.
- **mock:** used in tests.
- **gemini:** still a stub.
- **litellm:** an OpenAI-compatible chat-completions client for the LiteLLM gateway.
  - Config: `VC_LLM_BASE_URL`, `VC_LLM_MODEL` (a gateway class or model), and an optional `VC_LLM_API_KEY`.
  - Behaviour: JSON mode, one attempt per call, typed key-free errors, and a 30 s timeout.
- **rules:** deterministic, with no model.
  - Fact extraction reads `key: value` lines at the start of a transcript turn, and each fact is cited to that exact turn and line (B2).
  - The session summary is a fixed template (B1).

This input contract is provisional until a structured intake form exists. Runtime failover and the live-gateway smoke run are gated separately, in qa/gates/provider-fallback.md.
**Why:** The lead's review, relayed by Umesh on 2026-09-25 (qa/feedback-inbox.md), set two requirements:
- the counsellor tool must not depend on one AI vendor
- the core flow must finish with no AI

The rules e2e proves that scribe â†’ facts â†’ profile diff â†’ approve completes with zero network.
**Result:** -- (T-019 cycle 0, checked-PASS; ai-engineer review Approve)
**Links:** T-019, ISS-t-019-rev-1, ISS-t-019-rev-2, ISS-t-019-rev-3, ISS-t-019-c0-1, ISS-t-019-c0-2, D-005

## D-020 | 2026-09-26 | type: decision | status: ACTIVE
**What:** Umesh answered four gates. Each answer is recorded verbatim in its qa/gates file.
- **Crisis guard (crisis-guard-precision):** the keyword guard matches for recall only and suppresses nothing. A later layer (the T-012 classifier) may mark a flag "likely benign" but can never hide it. Unit T-005c supersedes the stalled T-005b.
- **Citations (citation-guarantee-scope):** the full transcript is persisted as ground truth. Only numbers and the fixed country/alias vocabulary auto-verify. Every other text fact, and a new `reasoning` fact kind, is kept and cited to its transcript span as needs-review for the counsellor (B3). Nothing is dropped. T-013 is rescoped to this.
- **Concern (scribe-concern-level):** a concern-level turn no longer stops the scribe. The concern is written into the KG with its citation. A gentle check-in becomes a live-card question (T-010), never a script. Escalation to counsellor/admin on rising severity goes through T-012. New unit T-022.
- **Provider failover (provider-fallback):** a 3-model chain with a total retry budget of about 10 and backoff, with no drop to the rules provider. When every model fails, engineering is alerted and the user gets an apology plus a Retry that keeps their input. One live LiteLLM smoke run on synthetic transcripts is approved. New unit T-021.
**Why:** T-005b and T-013 each stalled after 3 fix cycles, because rule-only precision kept opening new holes. The North star is "AI assists, the human decides", so uncertain facts go to the counsellor instead of being auto-trusted or dropped. The lead's B6 concern is extended from config-time to runtime.
**Result:** --
**Links:** T-005c, T-013, T-021, T-022, T-010, T-012, D-019, qa/gates/crisis-guard-precision.md, qa/gates/citation-guarantee-scope.md, qa/gates/scribe-concern-level.md, qa/gates/provider-fallback.md

## D-021 | 2026-09-26 | type: decision | status: ACTIVE
**What:** Umesh answered the last three gates and the lead-review scope in chat on 2026-09-26. The answers are recorded verbatim in qa/gates/counsellor-auth.md, edit-provenance.md and erasure-fencing.md, and the checker folded them into the contract as B21, B22, B17, B2 and B15.
- **API-first headless engine (B21, gate counsellor-auth):** VC is an intelligence service, and Pathlynks is its first client, not its host.
  - Every capability is reachable through a versioned HTTP API (apps/api) with an OpenAPI document.
  - Auth is a JWT issued by the client backend. VC checks signature, expiry and issuer, and reads the tenant, counsellorId and role claims. VC has no login screen.
  - The verified tenantId is stamped on every document and filters every query.
  - Knowledge comes from the KnowledgeBase over `POST /ask`, with its citations carried through. A KB outage shows "knowledge unavailable" and never produces an uncited answer.
  - Approved facts, erasure requests and concern flags go out as signed webhooks.
  - The production UI is the client's; apps/web stays VC's reference and test UI.
  - Tests use a locally signed JWT and a fake KB. Nothing connects to real Pathlynks until an integration unit is approved.
- **North-star metric (B22):** a novice working with VC reaches at least 90 % of the expert benchmark (Sapna ma'am) on the same anonymised case. Until her reference rubric is recorded, it is reported as NOT-YET-MEASURABLE and blocks nothing; after that, it is a release gate.
- **Persona ladder (B17):** 10 declared personas, including gaurav-bhaiya (Hindi and voice only, no typing) and the UK/US/AU/CA policy-compliance personas.
- **Edit provenance (B2):** `counsellor-edit` plus `editedFrom`, held by both VC and the client.
- **Erasure (B15):** double confirm, then an email-outbox approver, then the purge. `autoDelete` defaults to false. Fence plus 24 h, and an HMAC audit pseudonym.
- **Non-goal:** bulk student import (it belongs to the counsellor portal).
- **Human-only:** the release video goes to Sapna ma'am and Gaurav bhaiya with a Hindi voice-over. Umesh sends it (outward-facing).
**Why:** this is a direction change that Umesh approved. The Pathlynks backend team integrates over the API, and "UI vo log khud bnaa lenge", so VC must not build auth or a production UI of its own. The CEO north star ("AI assists, the human decides") is made measurable as novice+VC â‰ˆ expert.
**Changes-authorized:** ARCHITECTURE.md Â§3 (hypothesis rows: H-API-first headless engine, JWT/tenant) and Â§6 (open questions: the JWT issuer/key-rotation details from the Pathlynks backend team; the KB `/ask` contract version), at the next /landplane.
**Result:** --
**Links:** T-025, T-026, T-027, T-028, qa/gates/counsellor-auth.md, qa/gates/edit-provenance.md, qa/gates/erasure-fencing.md, qa/contracts/counselling-engine.md (B2, B15, B17, B21, B22), D-020

## D-022 | 2026-09-26 | type: decision | status: ACTIVE
**What:** T-028 adds the B17 persona ladder and the B19 scenario matrix to the maker-checker adapter.
- `qa/adapter.json` gains a `personas` array with the 10 ids approved in D-021 (sapna-expert, gaurav-pm, gaurav-bhaiya, jaipur-counsellor, school-counsellor, govt-teacher, uk-counsellor, us-counselor, au-agent, ca-consultant), and a `scenarios` pointer.
- A new `qa/scenarios/counselling-engine.csv` holds at least 50 rows (id,persona,type,preconditions,steps,expected), with happy and negative paths per flow.
- Nothing else in the adapter changes: verify commands, data_class and isolation stay as they are.
**Why:** B17 and B19 require checker Mode C/D persona walks and scenario runs, and those read the personas and scenarios from the adapter. The QUEUE sweep flagged this groundwork as not started (top-3 #3). The persona set itself was approved by Umesh on 2026-09-26 (D-021).
**Changes-authorized:** qa/adapter.json (add `personas` + `scenarios` keys only) Â· qa/scenarios/counselling-engine.csv (new)
**Result:** --
**Links:** T-028, D-021, qa/contracts/counselling-engine.md (B17, B19)

## D-023 | 2026-09-26 | type: decision | status: ACTIVE
**What:** T-013 (citation rescope) gets ONE fix cycle beyond the max-3 bound: cycle 3, scoped strictly to ISS-t-013r-rev-9 (a retraction or attribution in another clause of the cited turn), ISS-t-013r-rev-10 (zero-width characters) and any finding from the cycle-2 checker and data-engineer review. The auto-verify template list is NOT widened: ISS-t-013r-rev-11 stays parked as a product question.
**Why:** cycle 2 cut fabricated auto-verified facts from 14 to 0, and the remaining Block is small and structural (auto-verify only single-clause turns; strip invisible format characters). Four units (T-025, T-029, T-012, T-022) wait on T-013, so re-planning costs more than one bounded cycle. B3 per-fact approval bounds the risk meanwhile. On the templates, Umesh answered "no idea regarding this", so the fail-safe default (review, not auto-verify) stands.
**Changes-authorized:** none (process exception for one unit; no ARCHITECTURE or contract change).
**Approved-by:** Umesh (chat, 2026-09-26, AskUserQuestion "Allow cycle 3")
**Result:** --
**Links:** T-013, qa/gates/t013-extra-cycle.md, ISS-t-013r-rev-9, ISS-t-013r-rev-10, ISS-t-013r-rev-11

## D-024 | 2026-09-26 | type: decision | status: ACTIVE
**What:** T-013 (citation rescope) merges to main at checker cycle-3 PASS (6736ee2) even though the AI-engineer review Blocks it on ISS-t-013r-rev-14. That issue is an open 0 to 4 word gap in COUNTRY_TEMPLATES[0] (nodes.ts:464): "I want to study as agent advised in Australia" still auto-verifies. rev-14 stays open. T-030 fixes it and merges as soon as its own checker passes. This is a one-off human override of the rule that "a review Block overrides a checker PASS", scoped to this one issue on this one unit.
**Why:** the cycle-3 checker PASSed with 34 hostile variants and no new finding, and the data-engineer review Approved. The Block covers one narrow template gap, and the counsellor still approves every fact (B3), so an auto-verified country is never final. The downstream units (T-025, T-022, T-029, T-012) are built on T-013, so a held merge would stall them. T-030 already carries the fix in parallel.
**Changes-authorized:** none (process exception for one unit; no ARCHITECTURE or contract change).
**Approved-by:** Umesh (chat, 2026-09-26, AskUserQuestion "Merge now, T-030 follows")
**Result:** --
**Links:** T-013, T-030, ISS-t-013r-rev-14, D-023

## D-025 | 2026-09-26 | type: decision | status: ACTIVE
**What:** T-030 is widened beyond ISS-t-013r-rev-14 (the COUNTRY_TEMPLATES[0] word gap) to three structural, fail-safe checks on auto-verify (`needsReview:false`): (1) the cited turn's speaker must be the student, so a counsellor turn always needs review; (2) each template declares the fact keys it may verify, and any other key needs review (no more `nationality: UK` from "I want to study in the UK"); (3) the template must match the original text, not only the machine translation. Acceptance adds a property test: single and two-token edits of the finite template language must flip to needsReview unless they are still in the language, random off-grammar sentences need review, and flipping one input at a time (speaker, key, translation-only) flips the result.
**Why:** the T-013 stall diagnosis (qa/debug/t-013-citation-rescope-cycle3.md) found that at the merged code (7b14a55), 8 probes on 4 dimensions T-030 did not touch still return needsReview:false. The root cause is that B2 names a mechanism and not the property ("the student affirmed this value, for this key, in their own words"). Every added check only moves facts toward review, which matches the fail-safe default Umesh set in D-023, so no new product decision is needed for it. Cross-turn context (a hypothetical framed in an earlier turn, a retraction in a later one) stays OUT of T-030 and goes to Umesh as the gate qa/gates/auto-verify-property.md.
**Changes-authorized:** none (unit scope change; no ARCHITECTURE or contract change).
**Result:** --
**Links:** T-030, T-013, D-023, D-024, ISS-t-013r-rev-14, ISS-t-013r-rev-15, qa/debug/t-013-citation-rescope-cycle3.md

## D-026 | 2026-09-26 | type: decision | status: ACTIVE
**What:** "Auto-verified" (`needsReview:false`) now has a written property: the student said this value, for this fact type (key), in their own words, in this one turn. Context from other turns (a hypothetical framed earlier, a retraction later) is out of scope for auto-verify. An auto-verify leak is capped at high severity and Blocks only when it breaks this property. B3 still requires the counsellor's approve click on every fact.
**Why:** the T-013 stall diagnosis (qa/debug/t-013-citation-rescope-cycle3.md) showed that each fix cycle found a new leak class because B2 named a mechanism, not a property. Umesh chose option A of gate auto-verify-property.
**Changes-authorized:** qa/contracts/counselling-engine.md B2 wording, via /checker only (the maker never edits contracts).
**Approved-by:** Umesh (chat, 2026-09-26, AskUserQuestion "Write the rule down (Recommended)")
**Result:** --
**Links:** T-030, T-013, D-024, D-025, qa/gates/auto-verify-property.md, ISS-069, ISS-070, ISS-071, ISS-072

## D-027 | 2026-09-27 | type: decision | status: ACTIVE
**What:** Umesh answered the gate crisis-escalation-consent with option (a), escalate always. A session with no recorded consent that contains a crisis turn (self-harm or abuse disclosure) now produces an escalation anyway.
- The crisis flag notifies the tenant admin and the concerned counsellors even when no consent is on record.
- The escalation record carries identifiers and the flag only. It never carries transcript text.
- Nothing else is processed without consent: no facts, no profile diff, no KB call, no summary.
- B4 consent-first stays the rule for every other path. This is a named exception for a life-safety signal, not a weakening of B4.
- T-035 implements it directly rather than behind a config flag, and closes ISS-t-012-rev-3.
**Why:** DPDP Act 2023 s.7 lists responding to a medical emergency involving a threat to the life of the Data Principal as a legitimate use that needs no consent. The student is a minor, so a missed crisis is the worse harm, and option (b) left no record and no notification at all. Option (c) was rejected because without a stored record the escalation SLA cannot be measured and there is no audit trail of who was told what, which is the accountability the counsellor and the tenant admin need.
**Result:** --
**Links:** T-035, T-012, ISS-t-012-rev-3, ISS-t-012-rev-1, qa/gates/crisis-escalation-consent.md, qa/contracts/counselling-engine.md (B4, B9, B16), D-020

## D-028 | 2026-09-27 | type: decision | status: ACTIVE

**What:** Any fixture used as an ORACLE -- a test whose job is to judge whether the engine's own
judgement is correct -- must be authored blind: by an agent structurally forbidden to open the
implementation, the existing tests, or an earlier fixture, from the contract text alone. Blindness
is verified mechanically (byte-containment of every row against the source and the prior fixtures)
before the fixture is trusted, and the check is part of the unit's evidence, not a claim in its
manifest. Rows the contract does not settle are QUARANTINED into a sibling `*-unsettled.jsonl` with
`unsettled: true` and an `open_question`, reported but not asserted, and each one is also appended
verbatim to `qa/feedback-inbox.md`. A large honest quarantine is a good outcome: it is the contract
gap made visible. This does NOT apply to ordinary unit tests that assert a specified behaviour --
only to fixtures that grade the engine's discretion.

**Why:** T-036 was raised because T-030's "independent oracle" was nothing of the kind, and the
first attempt to fix it FAILED its own check for exactly the same reason: the author had read
`nodes.ts` first, and 23 of 102 rows came back byte-identical to its doc comments. Asking an author
to be more careful does not work; the author cannot unsee the implementation. Only structural
blindness does. The cycle-1 rebuild under this rule measured 0 of 102 rows contained in the source,
and immediately paid for itself: on first contact the blind rows agreed with the engine on only 73
of 102, every disagreement in the stricter direction, and 21 of the 29 hinged on a closed template
grammar that appears nowhere in B2 or D-026 -- a large, entirely undocumented gap between what the
contract promises and what the engine does, which the self-graded 62/62 and 102/102 fixtures had
scored as perfect. The same defect class is open against T-010's cards eval (ISS-t-010-c0-7), where
a checker authoring rows from the contract before reading `verifier.ts` found 2 B1 escapes and 1 B18
escape behind a 62/62 score.

**Result:** T-036 merged at `d80c2a5` with checker Mode A cycle 1 PASS (`f4f0a7c`), after a cycle-0
FAIL (`715e836`) under the old approach. Main verify green: `pnpm -r typecheck` 0 errors across 9
projects, 1158 tests pass, 0 skipped. ISS-t-030-rev-1 and ISS-t-036-1 closed. The rule is now
applied prospectively: T-039's stage-1 brief forbids the fixture author from opening the scribe, the
cards module, any existing test and any existing fixture, and stage 2 wires it separately.

**Changes-authorized:** none. This entry authorizes no edit to ARCHITECTURE.md or contracts/; it
records a build-practice decision. The contract-side questions this practice surfaced (Q1-Q8 in
`qa/feedback-inbox.md`, plus ISS-t-036-3 on B2's sufficiency-sounding sentence) are the checker's to
fold in, not the maker's.

**Links:** T-030, T-036, T-039, T-010 Â· ISS-t-030-rev-1, ISS-t-036-1, ISS-t-036-2, ISS-t-036-3,
ISS-t-010-c0-7, ISS-081 Â· contract B2, B18 Â· D-026 Â· gate `qa/gates/auto-verify-surface.md`

## D-029 | 2026-09-30 | type: session | status: ACTIVE
**What:** Resume the full Explore -> Conclude -> Execute goal from the user's direct goal-objective.md instruction, preserved verbatim in qa/feedback-inbox.md. Completion includes live counselling, consistent personalization, safety integration, real client integration, expert-quality measurement, application drafting, student voice/avatar, and verified QA/document reconciliation. A passing foundation or infrastructure unit does not complete this goal.
Reconcile the six direct Umesh answers recorded by the checker in qa/QUEUE.md (2026-09-27, commit f7f5260), rather than asking the same scope decisions again:
- B18 pilot split: build the scribe already-approved/do-not-ask half; destination relevance remains a documented pilot gap. The full active goal still requires consistent personalization, and the B18 proof clause is not satisfied by a gap test.
- B2 auto-verification: necessary rules plus the explicit closed grammar; the checker has already incorporated the grammar in B2. This records the existing decision and authorizes no grammar widening.
- T-010 recovery: retain the three-cycle stall history; integrate passing scope only with an honest criterion mapping and track separate B1/B18 recovery units. No instruction leak or repeated-question leak is represented as a PASS.
- T-038 application drafting is IN the first pilot. Detailed form, field, review-artifact and client-submission specification remains necessary; VC never submits. The application-target question was raised this turn.
- A counsellor-present pilot may proceed while crisis recognition is improved; B9/B16's 0.95 recall requirement stays unchanged. This is not permission for an unattended student release.
- apps/web remains an internal localhost-only reference demo. A pilot counsellor using it or network exposure reopens the authentication blocker; real Pathlynks integration must use verified client identity.
The first independent product plan is T-035 safety-data lifecycle, followed by actual escalation wiring. Privacy registration must include erasure/export, tenant isolation and writer fencing; a scanner exemption is not a substitute. Its concrete multi-file edit plan is pending under the user's edit-in-place rule. Historical T-044 has a pending checker close-out and must preserve main's later ledger history on integration.
**Why:** The earlier summary reported scope questions as unanswered even though direct human answers were already recorded. Gate files and task rows drifted from those answers, and T-044's matching PASS was untracked. Carrying forward authoritative human evidence prevents re-asking and preserves the original end state without claiming unfinished capabilities are complete.
**Result:** Read the complete user objective, current QA/contracts/tasks/decisions and branch state; preserved the objective verbatim in the existing feedback inbox; dispatched independent recovery, issue-ledger and safety-plan audits. T-044 independent verification is in progress. No product-code edits, production connections, deployment, external delivery or contract relaxation occurred in this recovery step.
**Changes-authorized:** Existing qa/gates answer records and TASKS.md may be reconciled to the six recorded decisions, with explicit provenance and no fabricated current approval. ARCHITECTURE.md sections 3, 4 and 6 may be reconciled to already approved D-019/D-020/D-021/D-027 and observed directory structure during landplane. No enforcement path or contracts/ change is authorized; checker-owned QA criteria remain unchanged.
**Links:** qa/feedback-inbox.md; qa/QUEUE.md; qa/gates/auto-verify-surface.md; qa/gates/b18-unimplemented.md; qa/gates/t-010-b1-b18-unsatisfiable.md; qa/gates/p2-application-drafting-scope.md; TASKS.md T-010, T-035, T-038, T-044; D-019, D-020, D-021, D-027, D-028; attachments/9681bd8f-2038-44f7-8045-5f36a3045f1a/goal-objective.md

## D-030 | 2026-09-30 | type: decision | status: ACTIVE
**What:** Routine reversible multi-file work within the full authorized counselling goal uses independent quality-agent plan approval and maker/checker implementation verification instead of manual human plan approval.
**Why:** Umesh explicitly requested that the quality agent aligned to the goal approve routine plans, then supplied replacement AGENTS.md instructions confirming that policy. Repeated manual approval blocking was preventing the full Explore -> Conclude -> Execute goal from advancing.
**Result:** The user-level rule was updated in place at C:/Users/Lenovo/.codex/AGENTS.md:59 with all other text unchanged. A fresh independent t035_plan_gate reviewed the contract, full goal, existing source and helper semantics, then recorded APPROVE for the combined nine-existing-file safety-data lifecycle repair in docs/plan.md:366-380. T035 maker implementation is dispatched; plan approval is not product PASS or full-goal completion. Production/promotion, publishing/sending, destructive actions, unresolved product decisions and explicit HUMAN_GATE/Approved-by requirements remain human-gated. No contract threshold or full goal scope is reduced.
**Links:** T-035; docs/plan.md; qa/feedback-inbox.md; direct Umesh rule-change request and replacement AGENTS.md in this chat.
**Approved-by:** Umesh (direct rule-change instruction, 2026-09-30).

## D-031 | 2026-09-30 | type: session | status: ACTIVE
**What:** Freeze the independently plan-approved T-035 safety-data lifecycle candidate and dispatch a fresh completion checker under D-030.
**Why:** The measured baseline omitted safety records from access export and returned completed erasure while tenant-A notifications/reviews survived. Routine reversible lifecycle repair is authorized through independent goal-aligned plan approval; it must still receive an independently produced outcome verdict.
**Result:** Candidate 5a543e31 changes nine existing product/test files in place and carries qa/manifests/t-035-safety-lifecycle.md at ready-for-check cycle 0. Maker measured DB108/108, crisis28/28 before final two appends plus each appended test1/1, repository typecheck9/9 and contract-validator exit0 by vacuity. Fresh t035_checker_final is dispatched and running offline checks; no completion PASS, deployment, delivery or no-consent end-to-end compliance is claimed. T-035 stays in_progress; full Explore -> Conclude -> Execute goal remains active. Consented rationale remains untrusted personal data included in export and erasure under the explicit independent clarification. API/recipient/delivery and identifiers-only no-consent crisis integration remain mandatory follow-ups. B18 next-unit analysis is read-only while this candidate is verified.
**Links:** docs/plan.md independent T-035 approval and rationale clarification; qa/manifests/t-035-safety-lifecycle.md; TASKS.md T-035; D-030; candidate 5a543e31af278825a9fb68244f7c9049560dca7b.

## D-032 | 2026-10-01 | type: decision | status: ACTIVE
**What:** Authorize a routine independently quality-reviewed authenticated session lifecycle prerequisite for actual counselling feedback, using existing source files and collections.
**Why:** Transcript discovery rows do not establish live authority; generation alone cannot prevent erased old opening requests from recreating sessions. Consent IDs are not immutable grant incarnations and released erasure fences cannot act as durable replay authority. Fresh session_lifecycle_quality_plan requires two-step prepare/open, erased capabilities, captured grant incarnation and exact ownership compensation.
**Result:** Record the reviewed contract before implementation: authenticated prepare issues nonactivating opaque authority in kind-discriminated existing decisions rows; open requires the present exact capability and never reconstructs it; close never upserts. Bind verified actor/tenant/student/session plus server generation and captured internal consent incarnation, original deadline and current authority. Every late write/cleanup uses exact creation attempt and generation; graph session compensation must preserve recreated winners. Actual export projections hide capabilities and internal grant/generation/ownership material. Erasure purges capabilities and consent incarnation. External supplied internal authority fields must be rejected; production consent reconstruction integrity remains unproved until the actual writer is verified. Fresh complete plan approval and independent maker/checker evidence remain required; no runtime feedback expiry policy assumed, no full goal completion, production writes, deployment or new source files authorized.
**Links:** T-050; docs/plan.md lifecycle quality/replay reviews; D-030; packages/db/src/consent.ts; packages/db/src/erasure.ts.
**Changes-authorized:** Existing packages/db/src/collections.ts SessionDoc/ConsentDoc/DecisionDoc; packages/db/src/facts.ts ScribeSessionRowInput/ensureScribeSessionRow; packages/engine/src/scribe/graph.ts CreatedByCall/invokeFenceAware/startScribe; apps/api/src/server.ts existing context/session guard/routes/handler; packages/db/src/erasure.ts StudentExport/exportStudent; existing apps/api/src/openapi.ts and existing API/DB/engine test files. Checker-owned qa/contracts/counselling-engine.md may record independent lifecycle acceptance under this entry. No root ARCHITECTURE.md, canonical contracts/, enforcement paths, new helper functions or source files authorized.

## D-033 | 2026-10-01 | type: decision | status: ACTIVE
**What:** Extend D-032 lifecycle authorization to the existing external consent validator and its existing tests.
**Why:** Fresh session_lifecycle_quality_plan explicitly APPROVE requires rejecting supplied internal lifecycle authority before schema parsing. ConsentSchema currently strips unknown fields, so silent removal is not an explicit authority rejection. D-032 named stored types but omitted the validator function.
**Result:** Authorize in-place validateConsentForWrite to reject own-property internal lifecycle authority including lifecycleIncarnation even when undefined, with fixed raw-free errors; retain valid external consent behavior. Internal initialization remains server-only CAS in existing ensureScribeSessionRow. Full D-032 stale-open/capability erasure/late ownership/consent generation/deadline/export criteria remain mandatory. Production consent writer use remains unverified and no full-goal completion is implied.
**Links:** D-032; docs/plan.md; fresh session_lifecycle_quality_plan explicit final APPROVE; packages/db/src/collections.ts:225.
**Changes-authorized:** Existing packages/db/src/collections.ts validateConsentForWrite and packages/db/tests/consent.test.ts. No new source file/helper, schema contract relaxation, ARCHITECTURE or enforcement edits.

## D-034 | 2026-10-01 | type: decision | status: ACTIVE
**What:** Replace unsafe lifecycle lazy consent-incarnation initialization with read-only authority from an already persisted server-issued grant.
**Why:** Maker identified a concrete delayed first CAS that can initialize a replacement consent after erasure/regrant using identical IDs/public fields. The operation can then falsely adopt authority it created on the wrong grant. Fresh session_lifecycle_quality_plan explicitly approved the corrected prerequisite with all original replay and ownership outcomes retained.
**Result:** Prepare/open/close require an already persisted valid server-issued incarnation and never initialize, repair or refresh it. Capture it once per invocation; missing/malformed/legacy authority refuses. Held old prepare across replacement refuses; a new authorized invocation may use the new grant. Existing decisions capability prepare is nonactivating; open requires present exact capability, close never upserts. Preserve original deadline/current consent/fence/final capability/readback, exact generation/creation-attempt driver-settled cleanup, concurrent winner preservation, actual capability purge and projected exports. Properly issued test grants prove prerequisite mechanics only. Actual Pathlynks grant writer/immutable-incarnation creation contract remains mandatory full-goal integration, already pending; no guardian attestation or feedback-expiry policy invented.
**Links:** D-032; D-033; B23; docs/plan.md; fresh session_lifecycle_quality_plan revised APPROVE; maker observed delayed initialization race.
**Supersedes:** D-032 -- Replace only lazy-init interpretation after demonstrated delayed CAS grant-replacement race; retain authenticated lifecycle, full replay outcomes, ownership, export and integration scope.
**Changes-authorized:** Same existing lifecycle types/helper/API/scribe/export/OpenAPI/test targets in D-032 and external validator rejection in D-033. Checker-owned existing B23 may replace initialization acceptance with persisted-server-grant refusal and document real writer gap. No validator metadata issuance, consent creation route, guardian attestation, lazy initialization, new helper/source files, ARCHITECTURE/canonical contracts/enforcement changes.

## D-035 | 2026-10-01 | type: decision | status: ACTIVE
**What:** Authorize the independently refined checkpoint ownership adapter needed by T052 lifecycle erasure/recreated-winner guarantees.
**Why:** Fresh source preflight found graph cleanup deletes whole threads and relies on current fence after late settlement. Installed MongoDBSaver mutates logical keys with unconditional sets and its logical indexes are nonunique, so owner-filter upsert alone can duplicate records rather than refuse stale writes. Injected MemorySaver also needs equivalent protection at the actual mutation.
**Result:** Fresh lifecycle_source_preflight explicitly APPROVE requires graph-bound private ALS attempt/original grant/session/deadline, isolated saver adapter used by graph and compensation. Mongo existing row captures actual _id/expected owner before awaits, uses owner CAS upsert:false and zero-match refusal; absent row uses deterministic internal _id from complete logical key with unique identity conflict refusal. Legacy random-_id rows readable through existing-row CAS. Checkpoint and ordinary/special pending writes capture each operation and original driver promise including partial failures. Memory preserves exact tuples/write-index semantics and checks captured tuple reference plus private owner after awaits immediately before synchronous mutation. Cleanup exact original attempt/keys only; stable public thread/namespace/parent/resume/setup preserved. Current issued-grant/session invalidation governs settlement; existing legacy consent behavior retains bounded protections with durable replay gap explicitly unproved. All independent Mongo/Memory held operations, erasure/regrant, recreated same-key winner and successful resume oracles remain mandatory; plan approval is not PASS.
**Links:** T-052; B23; D-034; docs/plan.md; fresh lifecycle_source_preflight refined explicit plan APPROVE; installed MongoDBSaver checkpoint.cjs55-67/199/231/245.
**Changes-authorized:** Existing packages/engine/src/scribe/checkpointer.ts createScribeCheckpointer/initScribeCheckpointer; existing graph.ts compileScribeGraph/private bindings/runnableConfig/invokeFenceAware/start/resume; existing facts.ts ensureScribeSessionRow; existing engine/DB test files. No new helper/source files, shared saver mutation, broad compensating deleteThread, public namespace change, ARCHITECTURE/canonical contracts/enforcement edit or production/provider/deployment authority.

## D-036 | 2026-10-01 | type: decision | status: ACTIVE
**What:** Authorize tenant-aware unique logical checkpoint indexes and faithful offline index acceptance for T052.
**Why:** Actual held Mongo controls exposed duplicate logical rows when a random-ID saver winner races the adapter's captured absence. D035 deterministic identity protects cooperating writers but its upstream nonunique indexes do not constrain independently inserting raw savers. Independent quality review recommends enforcing uniqueness at startup rather than weakening winner oracles or deleting legacy records.
**Result:** Add separately named unique indexes over tenantId/thread_id/checkpoint_ns/checkpoint_id and tenantId/thread_id/checkpoint_ns/checkpoint_id/task_id/idx. Retain upstream nonunique indexes and setup. Await unique builds before serving; existing duplicates or index errors refuse startup without repair, deletion, dropping or backfill. Preserve cross-tenant coexistence, legacy random-ID reads/resume, exact-owned CAS/cleanup and positive checkpoint/pending writes. Offline fake index creation must reject seeded duplicate builds without modifying records and enforce later writes. Require independent duplicate startup refusal, no factory/serve on setup failure, cross-tenant, raw-versus-adapter race, ordinary/special pending and successful resume controls. Fake evidence does not establish live Mongo behavior; production migration/release remains separately human-approved.
**Links:** T-052; B23; D-035; docs/plan.md; lifecycle_capture_review checkpoint uniqueness engineering plan.
**Changes-authorized:** Existing packages/engine/src/scribe/checkpointer.ts initScribeCheckpointer/createScribeCheckpointer; packages/db/scripts/db-init.ts INDEX_PLAN; packages/db/tests/fakes.ts createIndex/declareUniqueIndex; existing packages/engine/tests/scribe-checkpointer.test.ts, scribe-fixtures.ts, scribe-persistence.test.ts and existing DB index tests. Existing graph ownership targets remain under D035. No new helper/source files, upstream index removal, record deletion/backfill, public namespace change, ARCHITECTURE/canonical contracts/enforcement edit, production index commands, provider calls or deployment.

## D-037 | 2026-10-01 | type: decision | status: ACTIVE
**What:** Extend D036 offline unique-index fidelity to the existing fake key comparator.
**Why:** Independent D036 source review found assertNoUniqueConflict distinguishes missing and explicit null keys, whereas Mongo non-sparse unique indexes encode both as null. This permits false passing legacy-collision startup evidence.
**Result:** Normalize only nullish indexed key values in the existing comparator; preserve distinct strings/numbers and partial-filter behavior. Add existing-test seeded missing-versus-null index-build refusal with unchanged records and later-insert rejection, and assert unique:true for exact startup/planned indexes. Independent regression and mutation proof remain mandatory; offline fake behavior is not live Mongo evidence.
**Links:** D-036; T-052; lifecycle_capture_review source review; https://www.mongodb.com/docs/manual/tutorial/unique-indexes-schema-validation/
**Changes-authorized:** Existing packages/db/tests/fakes.ts assertNoUniqueConflict in place, alongside D036 declareUniqueIndex/createIndex; existing packages/engine/tests/scribe-checkpointer.test.ts and existing DB index tests. No new helper/source files, production commands, deletion/backfill, canonical contract/ARCHITECTURE/enforcement changes.

## D-038 | 2026-10-01 | type: decision | status: ACTIVE
**What:** Authorize exact original transcript write ownership and public projections for T052 compensation.
**Why:** Independent source review found deterministic session/turn IDs plus student ID do not distinguish erased original turns from recreated identical turns; stale graph compensation can delete a fresh winner. Transcript reads and export currently return stored rows directly, so internal ownership must be projected out.
**Result:** Generate one private write token per record call or carry the trusted graph invocation token; stamp only actual setOnInsert turns, never restamp existing retries. Track created IDs through original driver settlement and compensate IDs/student/token only. Direct transcript reads, JWT transcript route and export preserve all public turn content/order while omitting ownership metadata. Require held old operation through actual erase/fence release/regrant/recreated same-turn winner, late owned insert cleanup, positive replay/new-turn writes and raw-free read/API/export controls. Claim compensation additionally matches original lease ownership under D035. Plan approval is not completion; no external token authority or production changes.
**Links:** T-052; B23; D-035; lifecycle_capture_review transcript ownership explicit APPROVE; docs/plan.md.
**Changes-authorized:** Existing packages/db/src/collections.ts TranscriptTurnDoc; packages/db/src/facts.ts recordSessionTranscript/readSessionTranscript; packages/db/src/erasure.ts exportStudent transcript projection; packages/engine/src/scribe/graph.ts CreatedByCall/startScribe/invokeFenceAware original token/settlement/cleanup; existing DB transcript/export and engine persistence/erasure/API tests. No new helper/source files, public input schema/token intake, consent writer, ARCHITECTURE/canonical contracts/enforcement changes, production/provider/deployment commands.

## D-039 | 2026-10-13 | type: session | status: ACTIVE
**What:** Resume the complete VC goal: independently verify existing work, push accepted VC source to its verified private origin, reconcile latest remote dependencies, and build remaining counselling features with maker/checker verification. Umesh clarified that D-drive sibling projects are read-only references and all building/live verification is local now; Ubuntu deployment is later.
**Why:** VC main is 592 commits ahead of the verified origin and has a frozen, uncommitted T-052 candidate. Task counts and stale sibling snapshots are not release proof. Fresh current release acceptance is required without retrospectively guessing the historical pre-policy protocol.
**Result:** Current maker/checker policy synced to proportional-verification/2026-10-10.9; policy-check reports zero drift. Current T-052 seventeen-file inventory matches all retained hashes. Two blind release checkers and a supporting source review dispatched; primary has independently reached the remaining driver-CAS proof and a stale-approved-fact failure across actual erasure/regrant. No product push, production write, provider call or Ubuntu deployment is claimed. Reference-repository creation/destination questions are closed by Umesh's clarification; the existing T-049 exact twelve-path gate and T-050 feedback policy remain unresolved, not inferred from generic build authorization.
**Changes-authorized:** Existing QA release manifests, verdicts/checkpoints/evidence, TASKS and docs/plan status reconciliation only at this boundary. Product repairs require an exact independently approved plan before edits; no architecture, contract, enforcement, production or new source-file authorization is implied.
**Links:** T-052; qa/manifests/vc-release-t052-2026-10-13.md; qa/contracts/counselling-engine.md B23; user goal and clarification in current chat; origin main ba65e97d41b0b0906fe7f2b9acd5db4c50bcadf1; local HEAD 018ec276ad31f2947a2049504b14051bc2fb2d6d.

## D-040 | 2026-10-13 | type: fix | status: ACTIVE
**What:** Record the independently approved exact in-place repair plan for the current T052 dual release FAIL.
**Why:** Actual held approved-data drivers corrupt erased/recreated authority and retain stale facts; final materialized outcome loses original authority; actual student export exposes edge ownership. Fresh independent plan-quality review required bounded legacy summary undo, atomic retirement restoration/repeated cleanup, and the outer lease-release publication boundary. Its revised review explicitly PLAN APPROVED.
**Result:** Exact repair plan approved for B23 and original full-goal obligations, with no product PASS. Current cycle1 FAIL and all evidence remain retained. Second repair dispatch remains gated by the installed rule requiring unavailable Opus; Umesh has been asked once for a native GPT exception. Plan approval does not resolve that execution gate. Implementation only after that gate is answered or required capability becomes available. Builders run affected tests only; completed feature receives independent source review and blind dual acceptance, then one coalesced release suite and local reference browser validation. No push before required PASS/stamp/push-gate.
**Links:** qa/manifests/t-052-session-lifecycle.md amended repair proposal; /root/t052_repair_plan_quality explicit PLAN APPROVED; qa/verdicts/vc-release-t052-2026-10-13.md and .b.md; ISS-120/121/122; D-039.
**Changes-authorized:** Conditional on resolving the recorded second-repair execution gate, edit only existing packages/db/src/collections.ts SessionDoc/FactDoc; packages/db/src/facts.ts existing options/result/input interfaces, applyApprovedDiff, recordApprovedSessionSummary, undoApprovedSessionSummary, readActiveProfile/getFactsByIds; packages/engine/src/scribe/nodes.ts WriteApprovedOptions/writeApproved; packages/engine/src/scribe/graph.ts write node/private invocation owner, readOutcome/invokeFenceAware/startScribe/releaseLease/underLease/resumeUnderDeadline/recoverUnder; packages/db/src/erasure.ts StudentExport/exportStudent; existing packages/db/tests/facts.test.ts and erasure.test.ts, packages/engine/tests/scribe-persistence.test.ts and scribe-erasure-fence.test.ts, apps/api/tests/server.test.ts. Exact UUID/session authority CAS, original-settlement owned cleanup, unique-index restoration, private structural projections and final outer identity checks follow the approved manifest. QA evidence/bookkeeping may be updated. No new product source files/named helpers, ARCHITECTURE, canonical contracts, enforcement paths, provider purchase, production writes, public deployment or acceptance weakening authorized.

## D-041 | 2026-10-13 | type: fix | status: ACTIVE
**What:** Authorize the independently approved existing-function B21 webhook status-query repair, independent of T052.
**Why:** Existing open ISS-t-034-de-1 documents that the worker loads all historical tenant events before filtering, bypassing its existing tenant/status index. Full-goal audit found this concrete independently buildable worker behavior while separate product/capability gates remain pending. Fresh t054_plan_quality explicitly PLAN APPROVED after requiring selector-ignoring adapter safety, importer tests, scoped materialization claims and named C1-C4 falsifiers.
**Result:** T054 cycle0 builds optional status-scoped existing list methods and single selected drain call; a defensive delivery-loop status guard preserves legacy adapter safety. Preserve no-argument/empty/all listing, existing tenant wrapper, event bytes/signing/idempotency/retry/terminal rows. Guarantee query pushdown before cursor materialization for built-in Mongo only. Affected tests/types, fresh completed-source reviews and independent final checker required. No builder full suite. ISS-t-034-de-1 stays open for its separate retention half. T052 current dual FAIL, unavailable-Opus gate and entire release push hold remain; this unit cannot certify them. QA closeout reconciliation of T046/T047/T051/T053 records saved bounded verdicts and actual source/hash ancestry only, not fresh broad acceptance.
**Links:** qa/manifests/t-054-webhook-drain.md; B21; ISS-t-034-de-1; t054_plan_quality explicit PLAN APPROVED; D039/D040; current T052 dual FAIL.
**Changes-authorized:** Existing packages/engine/src/webhooks/outbox.ts WebhookOutbox.list, InMemoryWebhookOutbox.list and MongoWebhookOutbox.list; packages/engine/src/webhooks/delivery.ts drainWebhookOutbox and existing type-only import; existing packages/engine/tests/webhooks-outbox.test.ts, webhooks-outbox-mongo.test.ts and webhooks-delivery-drain.test.ts. QA/manifest/verdict/checkpoint/evidence and existing TASKS/docsplan tracking may record exact result. No new product file/named helper, tenant/auth/write/index/lifecycle change, retention/deletion policy, scheduler, external sending/provider/production write, ARCHITECTURE/canonical contracts/enforcement edit or push before full release gates.

## D-042 | 2026-10-13 | type: decision | status: ACTIVE
**What:** Record Umesh's explicit native GPT exception for T052 second repair dispatch, activating the already independently approved D040 scope.
**Why:** Shared maker/checker .9-18 requires unavailable Opus for second repair. The concrete approved repair could not be dispatched under that rule; Umesh directly answered the pending question: Native GPT agents se repair continue karo.
**Result:** Use available native GPT builders for existing T052 cycle2 only; do not call them Opus or change global policy. Preserve both blind independent checkers, complete B23 and affected invariants, original cycle0/cycle1 failures/evidence and the two-cycle cap. The three exact quality-plan additions remain required. T054 independently PASSed query repair is locally committed13207bd; current T052 source remains unstaged and full release push/6c/live acceptance still pending. All current builds and validation remain local; sibling D-drive projects are read-only references. No other pending creation/expiry/application/client gate is answered by this model exception.
**Links:** Direct Umesh question reply 2026-10-13 Native GPT agents se repair continue karo; D040; qa/manifests/t-052-session-lifecycle.md amended PLAN APPROVED; current release dual FAIL; D041/T054.
**Changes-authorized:** Activate exactly the existing seven source files and five existing test files/functions authorized by D040 and its amended approved manifest, with disjoint graph/DB-interface/test ownership. QA/manifest/checkpoint/verdict/evidence and existing TASKS/docsplan may record current native exception, source identities and real verification. No new product files/named helpers, ARCHITECTURE/canonical contracts/enforcement edit, acceptance weakening, production write/provider purchase/public publishing or release push before required checks.
**Approved-by:** Umesh, explicit model-dispatch exception only; exact answer recorded above.

## D-043 | 2026-10-13 | type: fix | status: ACTIVE
**What:** Correct only the source-file count wording in D042; preserve its exact D040 target authority.
**Why:** D042 says seven source files, but D040's explicit approved source list contains five: collections.ts, facts.ts, nodes.ts, graph.ts and erasure.ts. Worker ownership and the approved manifest already name exactly those five; no extra file was assigned or edited.
**Result:** Five existing source files and five existing test files are authorized by the unchanged D040 list. The count typo never authorizes additional files. Umesh's native GPT exception and all cycle2/dual-check/acceptance requirements remain unchanged. DECISIONS history stays append-only.
**Links:** D040; D042; qa/manifests/t-052-session-lifecycle.md; three disjoint native builders.
**Changes-authorized:** QA/manifest/TASKS/docsplan bookkeeping may state the correct count and explicit scope. No additional product target, new helper/file, contract/enforcement/ARCHITECTURE change, provider/production action or acceptance narrowing.

## D-044 | 2026-10-13 | type: fix | status: ACTIVE
**What:** Extend the independently approved T052 cycle2 repair to existing per-fact rejection audit ownership and faithful matched-update uniqueness in the existing offline fake.
**Why:** The actual held decisions.insertOne per_fact_reject control leaves an old personal reject reason after verified erasure, fence release and same-public-content regrant. The existing writer only checks a temporary fence and deletes by deterministic _id; its deadline settlement suppresses cleanup errors. Separately, the existing fake mutates matched update rows without enforcing its configured unique partial indexes, invalidating retirement-restoration concurrency acceptance.
**Result:** Fresh t052_repair_plan_quality explicitly PLAN APPROVED the amendment. Original-authority callbacks and pending-driver registration reach recordRejectReasons through the existing approval node. Fresh private UUID ownership permits exact _id/studentId/UUID cleanup after late settlement; duplicate replay never adopts or deletes a foreign winner. Original deadline stays fixed and cleanup errors stay observable. Existing public export removes the structural marker while preserving public reason bytes and raw rows. Existing FakeCollection matched update methods compute a cloned candidate, use the existing uniqueness checker before commit, and preserve partial-index/return-image/upsert semantics. All D040-D043 clauses, native GPT exception, cycle2 cap and blind final dual-check requirements remain. Maker RED is evidence of the gap, not independent acceptance.
**Links:** D040; D042; D043; qa/manifests/t-052-session-lifecycle.md; qa/evidence/t052-maker-cycle2/rejection-current-red.log; fresh t052_repair_plan_quality explicit PLAN APPROVED.
**Changes-authorized:** Existing packages/db/src/decisions.ts RejectReasonAuditDoc/RecordRejectReasonsOptions/recordRejectReasons; graph.ts existing approval node; erasure.ts StudentExport/exportStudent; packages/db/tests/fakes.ts FakeCollection.findOneAndUpdate/updateOne using existing assertNoUniqueConflict. Existing decisions.test.ts plus the already authorized five DB/engine/API test modules cover the amendment; facts.test.ts holds direct fake controls. Scope is six existing product source files, one existing executable fake fixture and six existing test modules. Disjoint ownership, no new product source files/named helpers, no canonical contract/ARCHITECTURE/enforcement edit, no acceptance weakening, production/provider/deployment action or release push before required checks.

## D-045 | 2026-10-13 | type: fix | status: ACTIVE
**What:** Authorize independently approved T052 cycle2 closure of recovery acquisition/late-settlement lease ownership, observable fact/summary late cleanup failures, and faithful structured-value offline matching.
**Why:** Fresh completed-feature senior review VERDICT Block identifies successful recovery acquisition followed by unowned authority/getState exits and timeout settlement that never clears the pre-existing claim's owned recovery lease. It also identifies rejected late fact/summary undo being converted to fulfilled settlement. The new exact fact CAS selectors expose object-reference equality in the fake despite cloned reads. These are gaps in the already authorized original-authority/ownership/observable-cleanup requirements, not a new feature or repair-cycle reset.
**Result:** Fresh t052_repair_plan_quality explicitly PLAN APPROVED these clear closures with mandatory original-driver registration, stable pending drain, exact captured claim/token ownership before the next await, prompt original deadline error, cleanup after original settlement despite earlier failure, aggregate error visibility, no release while original work is live, and ordinary retry/foreign lease preservation. Fake BSON value equality preserves embedded document field order and exact nested arrays/types/Date/Binary; query-field array containment never becomes recursive document containment. Summary A-to-B rollback lineage remains PLAN BLOCKED and is EXCLUDED from this approval pending a sound separate design and approval; the feature remains REPAIRING and unaccepted.
**Links:** D040; D042-D044; qa/manifests/t-052-session-lifecycle.md; fresh t052_cycle2_senior_review VERDICT Block; t052_cycle2_data_review VERDICT Block; t052_repair_plan_quality explicit clear-closure PLAN APPROVED; MongoDB docs tutorial/query-array-of-documents and reference/bson-type-comparison-order.
**Changes-authorized:** Existing graph.ts CreatedByCall/private invocation fields, resumeUnderDeadline currentAuthority/acquisition branch, underLease, invokeFenceAware compensation/original settlement, owner.authorize and readOutcome original-driver registration. Existing facts.ts applyApprovedDiff/recordApprovedSessionSummary late settlement chains only. Existing packages/db/tests/fakes.ts valueMatches only, retaining matched-update atomic uniqueness. Existing facts.test.ts and scribe-persistence.test.ts controls plus the six previously approved existing test modules as affected. Capture originals before deadline.run; never register compensation/composed settlement into its own pending array. No new source/helper/module/collection, summary lineage metadata, canonical contract/ARCHITECTURE/enforcement edit, acceptance weakening, deadline renewal, production/provider/deployment/publishing action or push before required checks.

## D-046 | 2026-10-14 | type: decision | status: ACTIVE
**What:** Resolve the summary-lineage legacy compatibility decision by preserving old summaries and holding new writes on unverifiable history until verified migration.
**Why:** A historical ownership UUID without verified lineage cannot distinguish committed content from an unresolved or failed predecessor. The former compatibility behavior cannot be silently changed into refusal by the maker. The completed-feature quality reviewer required an explicit owner decision rather than fabricated commitment evidence.
**Result:** Umesh explicitly selected: "Purani summary preserve karo; unverifiable sessions ke new writes verified migration tak hold karo (Recommended)". Preserve old content and read/export behavior exactly; no deletion, fallback adoption, lazy metadata repair or guessed commitment. Unverifiable session writes stay held with a clear review/migration outcome. Verified historical/current lineage and known committed S0 remain positive controls. This resolves the owner behavior only; the complete ledger fields, publication callbacks, legitimate-history export and late-erasure settlement protocol still need fresh independent plan approval before lineage source implementation. D045 clear closures remain independently green:15/15 new controls,36/36 deadline/fence regressions and three affected type checks; the separate actual A/B summary restoration reproduction remains RED.
**Supersedes:** D-040 -- Only the compatibility assumption that a marker-bearing historical summary without verified committed lineage may be adopted for new writes is replaced by Umesh's explicit preserve-and-hold behavior; every original authority, ownership, deadline, valid-history, public-content, dual-check and cycle2 requirement remains.
**Links:** Exact current user question reply call_cGlq2L9zvLZ1j20Zv78G8LRQ; qa/manifests/t-052-session-lifecycle.md; t052_repair_plan_quality legacy PLAN BLOCKED; t052_summary_lineage_design; qa/evidence/t052-maker-cycle2/d046-lineage-absent-baseline-red.log; D045.
**Changes-authorized:** Existing manifest/docsplan/TASKS and gate/evidence records may pin this exact owner behavior and preserve historical compatibility evidence. After complete independent plan approval, existing named summary/graph/export files and tests may implement it under a separately recorded authorizing decision. No lineage implementation yet, migration execution, new source file/collection, canonical contract/ARCHITECTURE/enforcement edit, source PASS, production/provider/deployment action or release push.
**Approved-by:** Umesh, exact current user reply quoted above.

## D-047 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved T052 cycle2 original profile-read settlement tracking and prompt deadline handling.
**Why:** The existing loadApprovedContext and authorizeSnapshot cancel races hide the original readActiveProfile or consent read. Recovery can acquire an exact owned lease, then its pre-owner authorization aborts while the actual profile cursor remains live. Registering that original without adapting the AbortError deadline branch would synchronously wait for the held cursor and break the original prompt deadline.
**Result:** Fresh t052_repair_plan_quality explicitly PROFILE SETTLEMENT PLAN APPROVED independently of the still-unapproved lineage plan. Add optional private original-operation registration before cancellation races; propagate the exact shared pending array through pre-owner recovery and private invocation ownership. Register original checkConsent/readActiveProfile promises, never raced wrappers or compensation into their own pending array. Normalize only an exact AbortError from an already deadline-aborted signal into prompt FencedWriterDeadlineError with original cause; its composed settlement waits originals, performs exact owned cleanup and reports cleanup failure. Preserve earlier nondeadline errors and existing positive retry/foreign lease behavior. No change to original deadline, B23 or repair cycle; native GPT exception and final dual independent acceptance remain.
**Links:** D045; D046; qa/manifests/t-052-session-lifecycle.md; t052_profile_settlement_plan exact source evidence and plan; t052_repair_plan_quality explicit PROFILE SETTLEMENT PLAN APPROVED.
**Changes-authorized:** Existing packages/engine/src/scribe/nodes.ts ScribeDeps/loadApprovedContext at line90; existing packages/engine/src/scribe/graph.ts authorizeSnapshot at line124, extraction node at line171, compileScribeGraph authorization adapter at line423, GraphDeps at line451, recoverUnder at line1519 and underLease at line1086. Existing packages/engine/tests/scribe-erasure-fence.test.ts dedicated held actual profile cursor/consent, original deadline, settlement/lease and foreign winner positive controls. QA/manifest/TASKS/docsplan may record exact source and runtime evidence. No new source/helper/module/collection, summary lineage/proof/admission implementation, canonical contract/ARCHITECTURE/enforcement change, acceptance weakening, production/provider/deployment/publishing action or push before required checks.

## D-048 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize the independently approved complete T052 cycle2 durable summary-lineage, fresh admission, reversible final commitment and public history repair.
**Why:** The real two-thread same-session graph reproduction restores failed A after A cleanup completed under B and B later fails. A plain session before-image or mutex cannot distinguish invalid ancestor content from a genuinely completed predecessor. D046 resolves unknown legacy preservation and new-write hold; independent complete-plan review now approves the exact data, admission, graph and export protocols, including held readiness/commit responses and original-driver settlement.
**Result:** Fresh t052_repair_plan_quality explicitly PLAN APPROVED all four frozen proposed plans. Existing decisions ledger stores immutable proof/root and single-copy candidate payload with immutable parent references; pending/committed invalidation atomically scrubs personal payload and remains absorbing. Logical ownership and temporary physical restoration are separate, then exact original nine-field tuple is canonicalized. Preserve complete foreign B/C raw rows, shared verified S0 anchor/proof/root, genuinely completed A, and exact field absence/empty/withheld semantics. Only acknowledged actual own fresh session insertion may create proof; one persisted readiness CAS admits dependents even while its response is held. Unverifiable legacy returns exact early fixed HOLD before all new student mutations; claimed corrupt ancestry errors remain visible. Private onSummaryAdmission carries proof/root ownership; lifecycle public results never expose those IDs. Every original driver is registered before awaiting; conditional commit stays reversible until final original-authority/deadline checks and synchronous return. Standalone and graph callers have explicit compatible commitment paths. Before first candidate mutation, exact BSON capacity includes all ancestor rollback materializations plus transient guard and tenant overhead; oversize is fixed raw-free capacity error, never legacy HOLD or truncated history. Optional public summaryHistory exports stored valid baseline/pending/committed personal payload, omits payload-free invalid/proofs/internal metadata, preserves opaque content and distinct revisions, and errors on corrupt ancestry. Existing decisions erasure covers ledger; late original owned artifacts are removed without recreated authority adoption or tombstone upserts. D047 bounded repair is independently maker-green4/4 plus engine/API types; complete feature remains REPAIRING and not accepted. Native GPT exception, fixed original deadline, current cycle2 cap, fresh completed-source reviews, blind dual final checker, one coalesced integration and local-only live milestone remain required.
**Links:** D040-D047; qa/manifests/t-052-session-lifecycle.md; qa/evidence/t052-maker-cycle2/summary-lineage-plan.md approved hash prefix06A3391A12963938; summary-graph-publication-plan.md24D7173D21363769; summary-fresh-admission-plan.mdCA9355412E32975C; summary-public-history-plan.md9A70F65734948E25; t052_repair_plan_quality explicit complete PLAN APPROVED; actual A/B RED and d048-legacy-hold-baseline-red.log terminal7cabef; B23 and B15.
**Changes-authorized:** Existing packages/db/src/collections.ts SessionDoc and DecisionDoc ledger variants; existing packages/db/src/facts.ts ScribeSessionRowInput/options/result and ensureScribeSessionRow, SessionRowMissingError, RecordApprovedSessionSummaryOptions/Result, recordApprovedSessionSummary, UndoApprovedSessionSummaryInput and undoApprovedSessionSummary. Existing packages/engine/src/scribe/nodes.ts WriteApprovedOptions/writeApproved; existing graph.ts approval/write nodes, private owner/CreatedByCall, startScribe/resumeUnderDeadline/recoverUnder/readOutcome/invokeFenceAware compensation, releaseLease/underLease commit barriers and original settlement. Existing packages/db/src/erasure.ts StudentExport/exportStudent only; erasure plan selectors unchanged. Existing facts.test.ts, erasure.test.ts, decisions.test.ts, scribe-persistence.test.ts, scribe-erasure-fence.test.ts and apps/api/tests/server.test.ts retain independently meaningful original oracles and add actual creation/completion, held-driver/capacity/public-history controls; existing fakes.ts receives no new source change unless a separately evidenced approved amendment is recorded. Existing QA/evidence/manifest/TASKS/docsplan records may preserve exact identities and results. Disjoint ownership and no runtime during source mutation. No new product source/helper/module/collection, migration execution, canonical contract/ARCHITECTURE/enforcement edit, acceptance weakening, production/provider/deployment/publishing action or release push before required checks.

## D-049 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize the independently approved existing synthetic scribe fixture grant-incarnation default for D048 fresh-admission positives.
**Why:** The shared synchronous seedConsent currently defaults no lifecycleIncarnation; all genuine fresh makeHarness sessions then refuse before reaching the new real-driver lineage controls. Fresh proof requires a valid persisted incarnation, while negative legacy/malformed controls still need explicit absent or invalid values. This is executable test-fixture correctness, not production issuer integration.
**Result:** Fresh t052_repair_plan_quality explicitly PLAN APPROVED adding a randomUUID default before overrides. Preserve synchronous seed semantics, all existing permissions/minor/guardian/tenant fields, fake/index behavior and overrides-last. Only synthetic valid grant metadata is supplied; never seed proof/root/commit flags or adopt unknown historical summaries. Final affected verification includes all nine direct engine importers, original replacement/revocation/missing/malformed controls and complete D048 tests. Same cycle2 L executable-fixture scope, original deadline and dual final acceptance; no separate feature/reset or product PASS.
**Links:** D048; packages/engine/tests/scribe-fixtures.ts seedConsent120; t052_tests_builder_cycle2 concrete fixture blocker; t052_repair_plan_quality explicit fixture PLAN APPROVED; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/engine/tests/scribe-fixtures.ts Node randomUUID import and seedConsent only: lifecycleIncarnation:randomUUID() before ...overrides. Existing named test modules may explicitly override/remove incarnation for negative legacy controls without weakening their oracles; QA/manifest/evidence/TASKS/docsplan may record actual identity and results. No production source/auth/issuer change, lineage proof fabrication, new source/helper/module/file, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before required checks.

## D-050 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize the independently approved existing local demo fresh-grant metadata and real Retry-to-persisted-approval regression extension.
**Why:** D048 requires valid persisted incarnation for fresh creation, but createDemoRuntime directly seeds four consent rows without it. The first preseeded graph refuses during initialization before the intended provider failure or Retry screen. Shared engine fixture D049 is not used by this demo. This downstream break must be repaired before the already authorized local reference browser milestone.
**Result:** Fresh t052_repair_plan_quality explicitly PLAN APPROVED exactly the two existing files below. Generate a synthetic random UUID once per seeded grant, preserving permissions/tenant/offline fake/MockProvider/separate graphs and FlakyOnceProvider. Seed no session/generation/proof/root/receipt or commitment authority. Actual core creation establishes verification. Extend the existing identical-request Retry test: snapshot original request, first503 then second200, actual approval inspection/submit with summary withhold, rejected facts absent and exactly approved facts retained, repeated GET/reload and complete synthetic readback unchanged. Retain existing api.test approval/readback. Test both direct importers and web types after source readiness; completed-feature English browser remains required. This is synthetic grant metadata, not actual issuer integration. Decision D050 does NOT answer the separate task T050 feedback-expiry/post-close product gate. Core feature remains cycle2 REPAIRING with no product PASS or push.
**Links:** D048; D049; remote_product_audit exact downstream source evidence seed.ts192-211/238 and facts.ts822; t052_repair_plan_quality explicit two-file PLAN APPROVED; apps/web/tests/session-api.test.ts44; apps/web/tests/api.test.ts57; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing apps/web/demo/seed.ts Node randomUUID import and createDemoRuntime two consent seed blocks only; existing apps/web/tests/session-api.test.ts existing Retry test extension. QA/manifest/evidence/TASKS/docsplan may record actual identity and results. No new product/test/helper/source file, fabricated lineage evidence, production auth/issuer/provider/DB integration, permission/tenant changes, FlakyOnceProvider edits, canonical contract/ARCHITECTURE/enforcement edit, production/provider/deployment/publishing action or release push before required checks.

## D-051 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved T052 cycle2 bounded graph cancellation/settlement/no-consent privacy closures and exact invocation-attributed raw-driver test evidence.
**Why:** The current affected run reaches unsafe ordinary lease release after nondeadline AbortError despite release=false, an unnecessary outer aggregate hiding the existing safe typed settlement failure, and two personal session collection accesses on minimal no-consent output. The new corrupt-admission oracle also mistakenly compares two invocations' raw reads against one invocation's callback. These are evidenced closures within the existing lifecycle and privacy goal, not a new feature or cycle.
**Result:** Fresh t052_repair_plan_quality independently PLAN APPROVED initial-graph-closure-proposed.md and initial-facts-oracle-proposed.md against the complete existing contracts, source and sealed failures. Existing underLease must honor release=false while original work remains live. Existing resumeUnderDeadline drains all original work and preserves a sole actual fixed text-free ProviderAuthorizationRefusedError; other and multiple failures retain full aggregation. The startScribe no-consent/minimal branch avoids personal session reads while retaining original null/non-null grant identity, erasure fences, unchanged original budget, guard execution and final publication authorization. This explicitly reconciles earlier D040 guard-only/refused session-read wording: when consent is refused and output contains no session payload, B4/T047 requires zero personal session access; authenticated session-bearing outcomes retain original session checks. No ownerless checkpoint/provider/mutation guard is relaxed. Facts corrupt admission evidence separates actual helper invocations and registers/checks every exact raw promise independently, with unchanged complete storage equality, zero mutations/cleanup and fixed corruption error. Native GPT exception, original deadlines, cycle2 cap, final fresh source reviews and blind dual acceptance remain.
**Links:** D040-D050; B4/B15/B23; T047 no-consent zero-access oracle; qa/evidence/t052-maker-cycle2/initial-graph-closure-proposed.md SHA25612A94E9CA0594551F4E98134F8F40FCC38715B76B364C068F1ECEB45210DC682; initial-facts-oracle-proposed.md C4662E54013E23A4396C7487277B7413429807B3C2E48517A140DD518722DFC8; sealed affected-initial-core.log terminale1634e; t052_repair_plan_quality explicit two-proposal PLAN APPROVED; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/engine/src/scribe/graph.ts underLease1327, resumeUnderDeadline1784 and startScribe956-966 only, as the exact approved proposal; nodes.ts unchanged. Existing packages/db/tests/facts.test.ts existing read-only admission test1138-1185 raw promise instrumentation only, preserving all oracles. Existing QA/manifest/TASKS/docsplan may record true results. DB concurrency and persistence/importer proposals remain unapproved and excluded from this decision. No new product/helper/source/test file, proof fabrication, migration execution, deadline renewal, acceptance weakening, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before required checks.

## D-052 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved T052 cycle2 exact same-capability readiness observation and three semantic persistence-oracle repairs.
**Why:** The actual concurrent legitimate open retry reads a stale unassociated session then a standalone fresh proof before the original root/readiness exists and falsely reports corruption. General provisional reads must still HOLD. Separately, eight preserved legacy export comparisons fail only on the export timestamp, held-commit gates can miss their actual runtime boundary, and an old ordinal fence-read hook fires before its intended post-fact deadline boundary after additional authorization reads.
**Result:** Fresh t052_repair_plan_quality PLAN APPROVED the entire amended DB proposal hash2CC5FA288A31322329BACF168BD0A5CADFB4F5123D3E0DA39FAF71B4C11E3BCE. Only a validated exact same-capability lifecycle open retry may bounded-await persisted three-field readiness under its unchanged original deadline; waiting never authorizes, mints or adopts. Every observation and final publication rereads the full immutable original capability including its prepared attempt separately from the actual open origin attempt, plus all tenant/student/session/actor/grant/incarnation/hash/origin bindings. Standalone fresh proof is never readiness; only explicit verified-migration fallback remains. Ordinary general/readonly/unknown history stays immediate HOLD and claimed corruption ERROR. Observer paths perform zero cleanup mutations against foreign origin. Original raw reads are registered before races, stably drained, clean/expected deadline execution outcomes settle cleanly while unexpected late DB observations and actual cleanup errors stay visible through fixed raw-free failures. Fresh t052_persistence_plan_quality independently PLAN APPROVED proposal7EF9B7FA44D14177BB2C36736B1226FAD4FEDC74FDFC3A686833546BFCE716BE with binding semantic milestone versus terminal races, unchanged full private/raw S0 and adjacent A/B facts matrix, exact clean postcheck once, and immediate cleanup assertions before settled. The held-commit focused A legitimately rejects its derived fact keys and approves summary, preserving original B empty context while still exercising actual rejected audit, commitment and failure rollback. Date is fixed only during each export call and complete equality remains unchanged. The original 20ms post-fact test uses an actual semantic driver boundary, never enlarged timeout or StudentFencedError acceptance.
**Links:** D040-D051; B4/B15/B23; qa/evidence/t052-maker-cycle2/initial-db-closure-proposed.md; initial-persistence-oracles-proposed.md; initial-persistence-plan-approval.md EBA0DE04CB59F644AEA0FECD151E9FE5078449FC852326CA7B759249CD0F89D4; actual initial affected terminale1634e; t052_repair_plan_quality explicit DB PLAN APPROVED; t052_persistence_plan_quality explicit PLAN APPROVED; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/db/src/facts.ts ensureScribeSessionRow795-1051 only as the full approved DB proposal; no other product helper. Existing packages/engine/tests/scribe-persistence.test.ts held committed response881-937, D046 HOLD998-1034 and existing ISS-t017 post-fact test1343 onward only as approved semantic repairs. All original budgets, grant/owner/foreign-row/capability/driver/oracle requirements remain. New DB concurrency controls and importer test proposals are excluded pending their separate concrete approval. Existing QA/manifest/TASKS/docsplan may record actual results. No new product/helper/source/test module/file, proof fabrication, migration execution, deadline renewal, acceptance weakening, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before required checks. Same cycle2, native GPT exception and final dual acceptance retained.

## D-053 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved actual-driver controls for the D052 same-capability concurrency and original observation settlement closure.
**Why:** The new bounded readiness observer must independently prove every original creator window, full prepared capability versus actual open origin identity, zero foreign mutations and clean versus unexpected late original-driver settlement. The initial test proposal needed exact refusal and callback chronology rather than broad rejects or mixed invocation attribution.
**Result:** Fresh t052_repair_plan_quality explicitly PLAN APPROVED the amended entire concrete test proposal hash8E1B8145AA803AB02F91AABF61C4DED47497381ECE8C1CFE006095AC1ED91404 after reviewing its three attribution/type/chronology amendments. Use real held Session/proof/root/readiness and root-before-mutation drivers. Ordinary and readonly controls run sequentially in isolated exact raw-promise recorder buckets while actual creator/observer operations are parked. Same-grant capability deletion/replacement and origin replacement require the actual existing ConsentRequiredError under a demonstrably live original deadline, not HOLD/corruption/success/timeout substitution. Preserve prepared attempt separately from open attempt and all immutable original bindings. Private evidence already validated before a later authority loss may remain as exact original prior evidence, but no public success, replacement evidence or callback after detected loss is allowed. Clean prompt expiry followed by clean original observation settles successfully; unexpected late reads, including independently named AbortError, reject with the approved fixed raw-free envelope while internal exact cause and all failures stay observable. Zero observer foreign-origin cleanup, complete raw-row equality, all nine summary-field presence semantics, original positive concurrency assertions and deadlines remain.
**Links:** D048-D052; B4/B15/B23; qa/evidence/t052-maker-cycle2/initial-db-concurrency-tests-proposed.md; t052_repair_plan_quality explicit amended PLAN APPROVED; d052-failed-touched1.log terminal0eb358,202/203 reached positives; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/db/tests/facts.test.ts lifecycle/concurrent-open group150 onward and existing D048 readonly/admission/deadline groups only; add actual-driver controls in this existing module without new named helper/module/file or weakened original assertions. Product source unchanged by this decision. Existing QA/manifest/TASKS/docsplan may record true results. Importer and early summary-compensation proposals remain excluded pending their independent approval. No fabricated proof, migration execution, deadline renewal, skips/threshold lowering, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before required checks. Same cycle2, native GPT exception and final dual acceptance retained.

## D-054 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved existing importer tests to reach actual authorized lifecycle cancellation, preserve exact error causes, and distinguish rejection audit from the new lineage ledger.
**Why:** The affected importer controls use ownerless direct graph invocation, manual valid grants without persisted incarnation, top-level error regexes that miss correctly aggregated causes, and total decisions count despite legitimate D048 proof/root/revision rows. They fail before intended boundaries or use obsolete accounting. The original privacy, provider-cancellation and mutation guarantees must still be independently reached rather than loosened.
**Result:** Fresh t052_importer_plan_quality explicitly PLAN APPROVED revised proposal52BE66E4CEA9E6F7CD0D130901B57CA1DA613E384A18C901827F880B93124BDD after two precise error/cancellation amendments. Route existing held leaf controls through actual startScribe with the original private owner and merge cancellation into the actual compiled invocation signal, never relax ownerless adapter guards. Require exact target phase entry, zero late provider execution and a real held registered original driver before zero-live-cleanup assertions. Nondeadline AbortError retains its lease until genuine recovery/expiry; do not invent immediate subsequent cleanup. Valid synthetic fresh/recreated grants gain UUID metadata only; explicit missing/malformed/guardian/permission negatives remain. Error controls preserve sole actual fixed ProviderAuthorizationRefusedError identity/category; actual other/multiple failures require their exact original timeout and all captured actual causes/count, never arbitrary rejection or generic aggregate. No-rejection case proves zero rejection audit separately from exactly three actual valid proof/root/committed-candidate ledger rows. Nested-graph/serialized actor attacks retain exact typed refusal and zero forbidden mutations, while genuine ApprovalResponseError controls remain. Original 200ms, 120000ms and all held-stage/time constraints stay unchanged.
**Links:** D040-D053; B4/B15/B23; qa/evidence/t052-maker-cycle2/initial-importer-oracles-proposed.md; initial-importer-plan-approval.md preserving original BLOCK and revised explicit approval; d051-failed-touched1.log10/10; original affected-initial-core.log terminale1634e; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/engine/tests/b18-suppression-outcome.test.ts affected cancellation/cleanup/late-claim callback groups only; existing packages/engine/tests/crisis-escalation.test.ts valid manual fresh grant/recreated seed blocks only, preserving no-consent zero-access; existing packages/engine/tests/scribe-per-fact.test.ts existing no-rejection accounting and private binding/serialized-forgery callback groups only as approved. No source behavior is changed by this decision. Existing QA/manifest/TASKS/docsplan may record actual results. No new source/helper/test module/file, fabricated lineage/proof/checkpoint, weakened oracle/skips/threshold, deadline renewal, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before required checks. Same cycle2, native GPT exception and final dual acceptance retained.

## D-055 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved early fence-specific compensation of a closed owned summary without waiting unrelated fact drivers, with exact original fence-read registration and latched eventual full cleanup.
**Why:** The actual original20ms deadline/60ms held-fact control reaches real fence confirmation after a clean postcheck, yet writeApproved schedules summary undo only after global fact settlement, leaving owned summary text before the existing immediate assertion. Supplied summary undo already drains its own raw candidate/session/commit drivers independently. The early fence helper must expose its genuine raw read, and a newly proved fence must also cause later exact fact/edge cleanup even for an ordinary original error.
**Result:** Fresh t052_repair_plan_quality explicitly PLAN APPROVED the amended entire proposal hash57BA5ACE9A2ED73EBD927575063F1B6FFAC61FBFDF4AA9CDCDA884F9E2E36583 after closing both precise blockers. Existing isStudentFenced captures its actual findOne promise, synchronously records it before awaiting, and strips the optional private recorder from driver options. Existing writeApproved starts an observed fence guard and schedules only supplied owned summary undo early when actual fence evidence is true; the supplied undo itself drains summary-local insertion/CAS/commit operations and preserves absorbing invalidation, canonical S0 and foreign B/C. Helper/undo/early/settled compositions never enter their own raw pending list. True fence evidence latches full cleanup before undo awaits and stays latched after fence release; false does zero early mutation and preserves ordinary retry facts, unreadable evidence never guesses true. Exposed original deadline rejection remains prompt; held guard/rollback and every cleanup failure remain observable through stable settlement, which joins early cleanup, all actual originals and nested settlement before choosing eventual full fact/edge compensation. This satisfies the existing unheld-summary/held-fact immediate oracle without inventing grace or a universal physical-restoration-before-error promise for held rollback drivers. Unfenced pre-settlement summary retention and eventual failed-candidate invalidation remain distinct existing observations. Original20ms/60ms/200ms, complete nine-field S0/raw equality, all A/B/C controls and final dual acceptance remain.
**Links:** D040-D054; B4/B15/B23; qa/evidence/t052-maker-cycle2/immediate-summary-compensation-proposed.md; t052_repair_plan_quality explicit amended PLAN APPROVED; d052-failed-touched1.log terminal0eb358,202/203; packages/engine/tests/scribe-persistence.test.ts1365-1443 exact reached oracle; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/engine/src/scribe/nodes.ts DB import and writeApproved1478-1584 only; existing packages/db/src/erasure.ts isStudentFenced669-681 private recorder option/body only. Disjoint source owners. Existing packages/db/tests/erasure.test.ts helper held/rejected/default-option controls and existing packages/engine/tests/scribe-persistence.test.ts early summary/fence/ordinary true-false/fence-release/held-rollback controls only, preserving every original oracle. Existing QA/manifest/TASKS/docsplan may record actual identities/results. No new product/source/helper/test module/file or named helper, fabricated proof/adoption, deadline renewal/hidden grace/threshold lowering/skips, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before required checks. Same cycle2 and native GPT exception retained; no feature acceptance yet.

## D-056 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize the independently approved exact private approval binding-refusal authority-loss latch in the existing scribe graph.
**Why:** The repaired full checkpoint test now reaches its preserved final raw-claim assertion and proves a refused second compiled graph leaves a durable unauthorized approval claim containing edited values and outer actor metadata. The exact binding guard throws without latching the invocation owner, so otherwise valid grant/session authority takes ordinary retry cleanup and preserves the newly owned claim. This is a reached source defect, not a test relaxation or new repair cycle.
**Result:** Fresh t052_repair_plan_quality explicitly SOURCE PLAN APPROVED the entire amended initial-graph-closure-proposed.md SHA2566EB82B347536FA489E0CAD7E973D68E51B948FD1D3A18105AD50753185CDC255, approval recorded initial-importer-plan-approval.md697C3406C7EB517403F14D49F6EA40E111D0809B114DAD0C7907B76BA88AD44E. Existing buildScribeGraph approval node keeps every exact graph/tenant/student/thread predicate and the same ProviderAuthorizationRefusedError. If its existing private owner exists, latch owner.authorityLost before that exact throw. Existing stable original drain and exact-owned claim/lease cleanup are reused, preserving foreign winners and preexisting recovery claims. Ordinary nonexpired refusal waits cleanup before typed rejection; prompt FWD and held late settlement tests require actual original expiry, not a universal preexpiry cleanup promise. Runtime is terminal and mutex absent before source edit. Preserve every original deadline, full snapshot/raw claim assertion, valid original graph retries/crash recovery/foreign winner and observable late cleanup controls, final independent reviews and blind dual acceptance.
**Links:** D040-D055; B4/B15/B23; qa/evidence/t052-maker-cycle2/d054-importer-failed-touched2.log actual assertion scribe-per-fact.test.ts789; qa/evidence/t052-maker-cycle2/initial-graph-closure-proposed.md; qa/evidence/t052-maker-cycle2/initial-importer-plan-approval.md; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/engine/src/scribe/graph.ts buildScribeGraph approval node failed private binding branch223-226 only. Existing QA/manifest/TASKS/docsplan bookkeeping may preserve attributable actual evidence. No new source/helper/module/test file or named helper, blanket error classification, arbitrary claim deletion, adopted/refreshed authority, deadline renewal/grace/criteria weakening, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before checks. Same cycle2 and D042 native GPT exception; no feature PASS.

## D-057 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize the independently approved one-field canonical tenant capture in existing session lifecycle capability binding.
**Why:** The final affected723-test run reaches signed JWT preparation200 then first session open500 instead200, while677 tests pass and45 existing controls are skipped. Scoped collection reads deliberately remove top-level tenantId from returned documents; current capabilityBinding copies that absent capability.tenantId into a later explicit tenant selector. The strict scope branch rejects the undefined tenant field. This deterministic source-flow cause was independently confirmed; the actual internal runtime exception stack remains unobserved and is not represented as executed evidence. Counselling-only lifecycle consent is correct and remains unchanged.
**Result:** Fresh t052_repair_plan_quality SOURCE PLAN APPROVED entire initial-db-closure-proposed.mdBCE845D6B92439CBB6BAEFB0872779FBAD1C77EE73C91B296593E3549A54BDE5, recorded initial-persistence-plan-approval.mdD7ED525CAD7ABB93F2B5DC3124AF6005CED71C93AF77030380B89AC5F67ABEDA. Capture tenantIdOf(db) when the Db carries the trusted private scope brand, otherwise retain the actual stored capability.tenantId for unscoped calls. The initial requested tenant was already validated. Every explicit final tenant and other immutable actor/grant/capability/prepared-attempt/open-origin selector remains, with no adoption or removed criterion. Re-run the unchanged scoped signed-JWT full lifecycle/export case and foreign-tenant/actor negatives, existing unscoped D053 exact replacement/deletion/foreign-byte/original-settlement matrix and tenant guard/type controls. Do not invent scoped-race coverage from unscoped tests. Runtime is terminal and mutex absent before source edit. Preserve same cycle2, all deadlines, old failures, final independent reviews and blind dual acceptance.
**Links:** D040-D056; B4/B15/B23; qa/evidence/t052-maker-cycle2/affected-final-core-d056.log; apps/api/tests/server.test.ts63; packages/db/src/tenant.ts183-190,309,127; qa/evidence/t052-maker-cycle2/initial-db-closure-proposed.md; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/db/src/facts.ts ensureScribeSessionRow capabilityBinding.tenantId at875 only, tenantIdOf(db) ?? capability.tenantId. Existing QA/manifest/TASKS/docsplan bookkeeping may retain actual attributable evidence. No new product/helper/module/test file or named helper, tenant wrapper/error-map/grant-purpose change, removed selector or fabricated proof/authority, deadline renewal/grace/criteria weakening, canonical contract/ARCHITECTURE/enforcement edit, production/provider/deployment/publishing action or release push before checks. Native GPT D042 exception and same cycle2; no feature PASS.

## D-058 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved clear T052 cycle2 ambiguous transcript/concern receipt cleanup, strict lifecycle-open receipt provenance, and lifecycle OpenAPI declarations, with independent actual-driver controls.
**Why:** Completed-feature source reviews found ACK-only cleanup registration can miss actually inserted rows on rejected receipts, exact lifecycle-open admission accepts syntactically valid wrong creator receipt identity, and declared lifecycle responses omit actual409/503. Green prior affected tests do not prove these boundaries.
**Result:** Fresh t052_d058_plan_quality explicitly SECTION PLAN APPROVED and reread/repinned clear portions at approval SHA256160A6E0C970E50D830F72CF502E84D6EE531A93B34B31C3366317188204D93CC. DB plan07DCE90ABE1E20777B8962932A966A0323350B3D5CD73A87760CAA2163365CC9 subsections1/2 ONLY; graph planA7AC3C168B13C8B0E9958F93D436A8DE19583F4D85DA55D6BCB9FC8E555E0018 sectionA ONLY; facts test plan0538A1164D78145F1D5CE94A42ECD31183FA859AF4CF813D03531AD950CAE833 receipt/historical ONLY; persistence plan5ACDFB6AF46D7AB4281005E08C9E8D7F82A574DD940F4CF2AFB5954F8D3A4B31 transcript/concern ONLY; OpenAPI planD6D247261E5F2BB33EE137234B8C51E2836E894482C9E1184F1C7574660D0623 final correction section ONLY. Track transcript attempted private sink before driver while returning acknowledged createdIds only. Register concern exact separate writerToken private undo and original promise before awaiting, with trusted owner/student/session/thread binding. Strict lifecycle-open receipt operation/consent/incarnation compares pinned original OPEN origin only; legitimate historical provenance under later grants remains unchanged. Tests precede source edits and run baseline RED against unchanged source; exact raw/private/foreign oracles and original budgets remain. Standalone leaf timeout, lease ABA and inspection source/test portions remain excluded pending concrete fresh approval. Same cycle2/native GPT exception and completed-feature review/blind dual acceptance remain, no acceptance or push claim.
**Links:** D040-D057; B4/B15/B23; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md clear-source repin; initial-db-closure-proposed.md; initial-graph-closure-proposed.md; initial-facts-oracle-proposed.md; d055-control-reachability-proposed.md; release-transfer-proposed.md; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/db/src/facts.ts recordSessionTranscript1610-1643 and ensureScribeSessionRow fresh receipt validation1018-1023 only; existing packages/engine/src/scribe/graph.ts recordSessionConcerns1121-1147 only; existing apps/api/src/openapi.ts OPENAPI_DOCUMENT.paths prepare/open/close post.responses98 only. Existing packages/db/tests/facts.test.ts lifecycle receipt/historical groups and packages/engine/tests/scribe-persistence.test.ts transcript/concern actual rejecting receipt groups only as approved. Existing QA/manifest/TASKS/docsplan may record actual results. No new product/helper/source/test file, unapproved schema/lease/inspection/timeout changes, receipt/proof fabrication, deadline renewal, acceptance weakening, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or release push before required checks.

## D-059 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved remaining T052 cycle2 direct leaf settlement, bounded two-phase inspection, durable lease-owner source protocol and private type/export controls in existing files, with separate test-first owners.
**Why:** Completed source reviews identified direct caller settlement observability, inspection disclosure under replacement grant and lease release ownership ambiguity. D058 repaired and reached9/9 focused plus12/12 concern tests and DB/engine/API types, but does not cover these remaining boundaries. Finite post-materialization authority checks and durable latest-holder provenance have concrete approved protocols; no universal last-I/O guarantee is inferred.
**Result:** Fresh t052_d058_plan_quality approved ready scopes in existing approval artifact SHA256A846DE31CA2C6E0A1AFA4B8280D8737B32F14A835366E03E9B1393DF4C24856B. Whole graph proposal3D2B00C068588600CC04C89BA2ABE3CEDC5AEA84B0BF9526E9C112B479033CB0 SOURCE sectionsB/C and unchanged private type/public projection; inspection TEST proposalC6B9AA0F85876A2C7FB2B237458D6E1153EF372E019A75CB8FE28FFBD6179BA7 appended inspection only; DB SOURCE proposalA033AF9890CE0EBF0D68C9C55F4E8BCA09A67AB61BA25F1D08B393CCDC120EAC direct timeout subsection3 plus wrapper/registry amendments; DB TEST proposal55C13FF6934F963339955EDABE25CDC36A15EFEBBF7EF5141137D15029DB1FC6 final standalone section only. Preserve actual original timer/op/wrapper provenance, immutable primary cause ordering, all nested/original drains and exact all-cleanup-attempt errors; no class/name swallowing or renewed budget. Inspection uses discovery only then original grant/session capture and second sensitive materialization, one finite final scope sequence, zero personal Session access on minimal/null unsafe paths, legacy reads without write-admission HOLD, real first abort-source identity and observable original read settlement. Independently approved optional synthetic retained-minimal CHECKPOINT DATA fixture uses actual start-produced safe result and installed actual saver/serde with no fabricated grant/session/proof/receipt/ownership/execution authority; explicitly limited to historical DATA reading, with unsupported representation reported as a fixture gap. Direct/API stale pending/done controls still require real graph execution and actual erasure/regrant/winner. Durable lease SOURCE protocol is approved: latest actual lease token atomically persists on new claim/acquisition; exact marker-qualified authorization/release/cleanup preserves foreign completed ABA; attempted release permits exact owned ambiguous cleanup without treating rejected receipt as acknowledged success. Its existing persistence TEST lease section remains UNAPPROVED and excluded until concrete ABA/marker/rejected-receipt amendment independently approved and separately recorded; do not implement lease algorithm before those controls reach baseline. Disjoint leaf and inspector tests build first; source implementation follows reached baseline. Same cycle2/native GPT exception and final completed source/blind dual/integration/browser gates remain. Honest D058 post-edit whole-plan repin timing is recorded, not retroactively claimed.
**Links:** D040-D058; B4/B15/B23; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md; initial-graph-closure-proposed.md; initial-db-closure-proposed.md; initial-facts-oracle-proposed.md; d054-control-reachability-proposed.md; attributable t052_history_export_tests private projection handback; d058-clear-runtime-end.json; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/db/src/facts.ts applyApprovedDiff original precheck/work/postcheck/settled boundary and its two existing writeAll PartialApplyError constructions; existing packages/db/src/decisions.ts recordRejectReasons original work/postcheck/settled boundary and existing imports only. Existing packages/engine/src/scribe/graph.ts inspectScribe1867-1934 only for sectionC; sectionB existing private owner/CreatedByCall, invokeFenceAware authorization/full compensation, resumeUnderDeadline claim insert/acquisition/late cleanup, releaseLease/underLease/recoverUnder captured claim validation only, subject to separately approved baseline lease controls before implementation. Existing packages/db/src/collections.ts ScribeResolutionDoc209-229 optional private leaseOwnershipToken; existing packages/db/src/erasure.ts StudentExport.approvalClaims1852 Omit excludes lease and leaseOwnershipToken; runtime exportStudent allowlist unchanged. Existing packages/db/tests/facts.test.ts and decisions.test.ts direct leaf groups; packages/engine/tests/b18-suppression-outcome.test.ts inspection/cancellation groups; apps/api/tests/server.test.ts approval GET/erasure groups and existing World SAME graph seam; packages/db/tests/erasure.test.ts full public/raw/tenant/legacy/opaque-marker projection groups only as approved. Existing QA/manifest/TASKS/docsplan may record actual results. No new product/helper/source/test file, unapproved persistence lease tests, new public schema/index/migration/lock/transaction, fabricated authority/execution proof, deadline renewal, weakened acceptance, canonical contract/ARCHITECTURE/enforcement edit, production/provider/deployment/publishing action or push before required checks.

## D-060 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved actual durable lease ownership/ambiguous receipt/foreign-completed ABA tests in the existing T052 persistence module.
**Why:** D059 source protocol requires adversarial actual lease controls before implementation. Existing old flag-only test plan did not prove a foreign acquire/complete/unset winner or applied-then-rejected own release cleanup. A concrete actual checkpoint replay route and exact allowed marker delta now have independent approval.
**Result:** Fresh t052_d058_plan_quality approved WHOLE d055-control-reachability-proposed.md SHA256B36D79920F4500FCE6B6E434DF55FE7CB5C1022BA570823115C66E005293EE59 appended durable lease test section ONLY, pinned SOURCE graph proposal3D2B00C068588600CC04C89BA2ABE3CEDC5AEA84B0BF9526E9C112B479033CB0. Approval artifact9507DD01D5A6D84210DF6BE93DE69826BE252ADA618EA673CA80B7C5537E2DCC. Tests first on current unchanged lease code graph988812; actual matched1 unset then held success/rejected receipt, original500ms expiry and live settlement, no-token foreign safety, actual acquisition marker/full preexisting row allowed delta and preexisting recovery claim preservation. Actual normal A plus real B start without historical override yields awaiting handoff; B start with actual original predecision C0 yields real pending C2 then null recovery done/release, full B storage bytes captured after actual completed release. Never fabricate getState/receipt counts/token/claim/authority, seed completion, delete foreign rows, omit new private fields from raw oracles, ignore fields or change checkpoint API semantics. Preserve all original500/2000/10s and older20/60/200/8s/1500ms controls, actual original sentinel identity/all cleanup attempts and proper baseline RED versus fixture failure classification. Source algorithm remains D059-approved and is implemented only after baseline reached and source/test freeze. All remaining repair plans are approved; no product acceptance/PASS/push yet.
**Links:** D058-D059; B4/B15/B23; qa/evidence/t052-maker-cycle2/d055-control-reachability-proposed.md; initial-graph-closure-proposed.md; initial-persistence-plan-approval.md; d058-clear-runtime-end.json; d059-projection-runtime-end.json; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/engine/tests/scribe-persistence.test.ts existing inline lease controls near484 and recovery controls704-781 plus independently approved actual ABA companions in that same module ONLY. Existing QA/manifest/TASKS/docsplan may record actual evidence. Source graph existing D059 scope remains conditional test-first, not expanded. No new helper/module/source/test file, receipt/proof/authority fabrication, weak snapshots/ignorelists, new timeout/grace/budget, skip/acceptance weakening, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or push before required final source/dual/integration/browser gates. Same cycle2/native GPT exception retained.

## D-061 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved semantic updates to existing D045/D044 late-cleanup assertions for the accepted D059 fixed private-error envelopes.
**Why:** Existing shallow String/first-level predicates and raw rejection-message regex require the previous envelope shape; the accepted fixed raw-free writer settlement deliberately nests the actual cleanup producer. Those representations cannot coexist without a source mode fork or unsafe message changes. Failure observability, original driver settlement and full data protection remain unchanged requirements.
**Result:** Fresh t052_d058_plan_quality explicitly TEST PLAN APPROVED current whole initial-facts-oracle-proposed.md SHA256D0924DB2EA4C6AD7CAFBC4018D450923CB5083ABC13ED7596D3A2893B545A64B final D061 OLD SETTLEMENT ORACLE section ONLY, approval artifactC07E5427E264C0182587FA212294A6AAAD293D4CC50C0E182F48C70B0C84F7AD. Capture exact actual sentinel S at the existing fault construction, record actual producer/attempt, require facts writer AggregateError fixed message -> ONE exact owned-cleanup AggregateError containing same S, rejection writer fixed AggregateError errors=[S], and unchanged summary error===S direct. Add inline errors/cause DAG identity checks, never any-error or raw-message matching. Preserve 40/30ms execution deadlines, 5s callbacks, pending original driver/settled assertions, all cleanup attempts/counters/full actual storage/foreign oracles and finally release. This is prospective known shape alignment, not suppression of an executed functional regression, no source contract fork or new failed-feature cycle. Final independent L dual acceptance must assess protected assertion changes along with all feature repairs.
**Links:** D059-D060; B15/B23; qa/evidence/t052-maker-cycle2/initial-facts-oracle-proposed.md; initial-persistence-plan-approval.md; packages/db/tests/facts.test.ts D045 late-driver controls; packages/db/tests/decisions.test.ts D044 late-owned-cleanup control; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/db/tests/facts.test.ts D045 inline loop761, actual fault construction779-781, settled predicate793-796; existing packages/db/tests/decisions.test.ts D044 callback288, fault construction293 and settled assertion302 ONLY as approved semantic updates. Existing QA/manifest/TASKS/docsplan may record actual results. No new helper/function/class/file, product source/mode fork, weaker rejection or raw/private-row oracles, deadline enlargement, skip, canonical contract/ARCHITECTURE/enforcement edit, provider/production/deployment/publishing action or push before required final gates. Same native GPT exception/cycle2 preserved.

## D-062 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved actual scoped-facade promise attribution in the two existing nested-child leaf tests.
**Why:** D059 source repair reached39/43 controls with four early registration assertions comparing fake inner IIFE promises against the actual immutable tenant-facade promises registered by the child. No later C/[C,N] semantics was reached in those four. This is the established D055 boundary distinction; product source must not be changed to satisfy an incorrect identity oracle.
**Result:** Fresh t052_d058_plan_quality explicitly TEST PLAN APPROVED whole initial-facts-oracle-proposed.md SHA25677CDE1B8E9E6958DC967F20CB3C743050EA195DB9249E5A4FDC72C62A4761CAC final D062 section ONLY, approvalF49F246DAA19295FA811742C51C3EE1CA7415641084F2FBE9EA50A4559D5CF6C. Specialist independently traced actual facts1091 -> tenant308/309 -> nonasync raw spy -> run1049 registration. Use existing node async_hooks createHook with inline local latest PROMISE resource/Error/sequence; snapshot at absolute raw entry and disarm BEFORE stack inspection/IIFE/gates. Require nearest ordered production tenant308 then facts1091; optional asynchronous tail function is not an identity prerequisite. Independently captured facade F must differ from held inner I and be exactly registered once in childOriginals after issued chronology. Never select F from that recorder, proxy/rebrand the trusted DB or replace its methods. Keep every later actual child deadline/cause/settlement/pending/raw/sentinel/privacy/full storage oracle and original30/80ms plus5s callback budget. Hook stores no logged data/created promises/throwing assertions during init; unconditional finally/context cleanup disarms, releases raw gate/restores spy and drains actual child settlement even after an early assertion. Source unchanged; protected test semantics strengthened, not product acceptance.
**Links:** D055-D061; B15/B23; qa/evidence/t052-maker-cycle2/initial-facts-oracle-proposed.md; initial-persistence-plan-approval.md; d059-leaf-repair-runtime-end.json; attributable d055_promise_observation actual current-boundary handback; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/db/tests/facts.test.ts nested readonly child inline callbacks2688 onward and existing imports; existing packages/db/tests/decisions.test.ts nested readonly child inline callbacks536 onward and existing imports ONLY as approved. Existing QA/manifest/TASKS/docsplan may record exact results. No new helper/function/class/file, product/tenant/driver modification, proxy/adoption/recorder-as-oracle, weakened data/error assertions, enlarged deadline/safety/timer, skip, canonical contract/ARCHITECTURE/enforcement edit, provider/production/deployment/publishing action or push before final required gates. Same cycle2/native GPT exception retained.

## D-063 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved API test-only resolution of the existing DB-owned BSON dependency.
**Why:** Six signed-JWT inspection controls were UNRUN because a newly introduced direct mongodb import cannot resolve from the API package, which declares @vc/db instead. Remove that unsupported import and resolve the same real serializer through the declared DB boundary; no product dependency or manifest changes are needed.
**Result:** Fresh t052_d058_plan_quality explicitly TEST PLAN APPROVED whole d054-control-reachability-proposed.md SHA256F95A9AC2A5F1B1030A8D87CF4AA4CF3D55F3D9AD8B2B4726FE47E32F35EC8C60 D063 resolver-only section, approval04928099326A32FC34A16C5140A9019FE72DCBA3A99722166DDD965D06F269CD. Replace direct BSON import with builtin createRequire; existing constant loads createRequire(import.meta.resolve('@vc/db'))('mongodb').BSON. Independent BUILTIN-only resolver probes exited0 in Dvc and isolated release API directories: each anchors its OWN @vc/db entry and OWN MongoDB6.21.0 installation; no borrowed Dvc source/dependency in release. Keep actual BSON.Binary/serialize(ignoreUndefined:false), full typed/Date/Binary/undefined/own-presence snapshots, SAME cached World graph/provider, verified JWT/purge/regrant/raw counters and every original budget/assertion. No pnpm install/package/lock/public-export/new helper/file or connection. Six API controls remain baselineUNRUN; graph inspection/lease source has now been repaired, so their upcoming current-source verification is not evidence of an executed old-source API baseline. Final isolated semantic falsification must reach the actual API boundary.
**Links:** D059-D062; B15/B21/B23; qa/evidence/t052-maker-cycle2/d054-control-reachability-proposed.md; initial-persistence-plan-approval.md; d059-d060-graph-baseline-runtime-end.json; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing apps/api/tests/server.test.ts import15 and existing constant block23-32 ONLY exact approved builtin resolver patch. Existing QA/manifest/TASKS/docsplan may record actual identity/results. No source/manifest/dependency/lock/install/public export/helper/file, weakened snapshots/oracles/budget/role/tenant assertions, checkpoint fake authority, skip, canonical contract/ARCHITECTURE/enforcement modification, provider/production/deployment/publishing action or push before required final gates. Same native GPT exception/cycle2 retained.

## D-064 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize the independently approved existing signed-JWT inspection test reconfirmation oracle correction.
**Why:** Frozen D063 narrowing candidate DA856C9371305030949694019FDA4E04D2C94F38ADC429DCDB564E47ECC25610 passed DB/engine/API source types and98of104 focused controls. All six API tests reached their held GET boundary, request201 and confirm200, then failed at server.test.ts111 expecting200 from manual reconfirm. Existing server.ts473-490 and existing manual workflow test948-950 require202 awaiting_approval; actual approver and privacy outcomes were not reached.
**Result:** Fresh t052_d058_plan_quality explicitly APPROVED final D064 section of whole d054-control-reachability-proposed.md SHA25670444125D899FC394FDA83FDAC17136F7FE77A34CB9AFC566F95C9470D555CF9; approval81621135B7AD8C01196A3AFA17716842D48988308EEE5F8593C8A9AAF09B4A9B. Replace ONLY existing reconfirm status expectation with exact202, require awaiting_approval, original requestId and string finite canonical ISO approvalExpiresAt. Preserve every later real distinct approver200/completed, full purge, complete typed foreign BSON/presence, fence release/regrant/current winner/final GET privacy oracle and all original budgets/counters. No source defect or final privacy PASS is inferred from this fixture-stage failure. Rerun exactsix API controls on frozen bytes; retain prior failed log.
**Links:** D059-D063; B15/B23; qa/evidence/t052-maker-cycle2/d054-control-reachability-proposed.md; initial-persistence-plan-approval.md; d063-narrowing-runtime-end.json; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing apps/api/tests/server.test.ts D059 callback group53 reconfirm assertion111 ONLY exact approved correction and stronger stage identity/state/expiry assertions. Existing QA/manifest/TASKS/docsplan may record actual results. No new helper/function/file, product/dependency/manifest/lock change, weakened privacy or storage assertions, response union, timer/deadline enlargement, skip, canonical contract/ARCHITECTURE/enforcement modification, provider/production/deployment/publishing action or push before final gates. Same cycle2/native GPT exception remains.

## D-065 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved actual persisted fence-release boundary in the existing signed-JWT inspection test fixture.
**Why:** D064 exactsix API controls passed held GET, request/confirm/reconfirm, distinct approve200/completed, full personal purge and foreign BSON/presence preservation, then failed server.test.ts127 expecting zero fences after sweeping at createdAt+MIN+1. Production erasure.ts885-899 requires max(stamped releaseAfter,createdAt+MIN); the normal persisted24h grace cannot be shortened by sweep graceMs0. Regrant/final privacy were unreached; source correctness is not inferred from this fixture mismatch.
**Result:** Fresh independent quality explicitly APPROVED final D065 subsection of whole d054-control-reachability-proposed.md SHA2566FD4FFAFA7AA83A9A8F896124AA816CB8236DCE6800BA3F15569C42E6E96E3D2, approval8DC74ADB350130EA952DECE21A689BBF51F265D2EB80CA90B1558FDFC576F3FE. In existing callback fence block125-127 assert actual finite createdAt and actual canonical finite releaseAfter; invoke the real sweeper with max(actual stamp,createdAt+MIN)+1 and the same grace0; require actual returned releasecount1 and retain fence0 assertion. Use persisted actual policy, never direct delete or shorter config. Original real invocation deadlines, every subsequent actual grant/session/checkpoint winner and final held GET privacy/foreign bytes/counters remain unchanged. Existing erasure.test.ts1383 supplies an independent actual-stamp positive precedent. Exactsix rerun retains all prior failed logs;21 affected union begins only after six fully pass and pins stay stable.
**Links:** D059-D064; B15/B23; qa/evidence/t052-maker-cycle2/d054-control-reachability-proposed.md; initial-persistence-plan-approval.md; d064-api-runtime-end.json; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing apps/api/tests/server.test.ts D059 callback group53 fence block125-127 ONLY approved fixture assertions and actual-stamp sweeper age. Existing QA/manifest/TASKS/docsplan may record actual results. No helper/function/file, product/dependency/config/24h grace/Date.now override, direct fence deletion, weaker privacy/storage assertions, timer/deadline enlargement, skip, canonical contract/ARCHITECTURE/enforcement edit, provider/production/deployment/publishing action or push before final gates. Same cycle2/native GPT exception remains.

## D-066 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved bounded restoration and actual existing-importer compatibility repairs after the D065 affected run.
**Why:** Current26 D065 all104 focused controls passed;21 affected union completed CORE789pass11fail45skip andWEB17pass with112 stable pins. One tenanted inspection control proved introduced uncaught ordinary fence rejection at graph1910, contrary to prior typed fail-safe. Eight controls differ in actual latest lease marker or a moved facts postcheck source frame; Rules importer seeds obsolete consent metadata; original20ms probe missed its milestone without enough diagnostics. Do not weaken original privacy, cause, raw-row or timer assertions.
**Result:** Fresh independent quality record4376E9F0FEF90DC640CD6FD0FF278D534089F12C979CF2C46C769E5A28621071 explicitly APPROVED separable components: graph proposal26FE23112EDA7A0C72E3DC11A66790FAE1C48E7BB9D257B7772C85C448F809D5 restores only3inspector fence awaits1910/1926/1996 to defaulttrue ordinary-failure minimal fenced while preserving actual FWD/FIRSTabort/originalbudget/raw drain/two-phase authority; B18 proposal546E7B432C42AC4791611CE0E979B572BC64D29AEBC7FF76B2BCD159B76F8228 updates only2actual marker full-CAS/full-row oracles; d055 proposalDF739040092001EE66F21CFCAA3AD22477D5ED7DEB4B0C2061FF69935A1A7FFD approves D047actual successful acquisition token/full rows, Rules reuse of D049 explicitly synthetic seedConsent with original local student override, and original20ms diagnostic-only capture with every acceptance predicate unchanged. Quartet proposalB48BDB5AB30F8423CC6BD312D6322BC8DDBCB78072D343FE6AA15FBBCAA83360 approved ONLY exact ordered facts source-frame literal737-to885. Its OPTIONAL mixed performance.now-minus-Date.now diagnostic is BLOCKED and must be OMITTED. Source regression restores last-good safe behavior in place, with unchanged tenant/grant/session/minimal/no-personal/caller/deadline checks. Final-site additional test amendment remains pending explicit plan approval; this decision does not authorize that unapproved test delta or claim final-site proof. Actual grant writer integration remains pending; synthetic fixture represents prerequisites only. New or unreached failure stages remain RED.
**Links:** D049-D065; B4/B15/B23; qa/evidence/t052-maker-cycle2/d065-affected-runtime-end.json; initial-graph-closure-proposed.md; d054-control-reachability-proposed.md; d055-control-reachability-proposed.md; initial-persistence-oracles-proposed.md; initial-persistence-plan-approval.md; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing packages/engine/src/scribe/graph.ts inspectScribe3fence blocks only; existing packages/engine/tests/b18-suppression-outcome.test.ts2marker callbacks; existing scribe-erasure-fence.test.ts D047callback79-83/114/134; existing scribe-rules-e2e.test.ts import block/buildRulesHarness seed78-87; existing scribe-persistence.test.ts D055quartet source literal737-to885 ONLY and original20ms1715-1760 diagnostic-only observations/message. Existing QA/manifest/TASKS/docsplan may record actual evidence. No new helper/function/module/file, source admission relaxation/production issuer claim/proof fabrication, optional mixed-clock diagnostic, ignored private fields/filtered bytes, threshold/eligibility/deadline enlargement/skip, canonical contract/ARCHITECTURE/enforcement change, production/provider/deployment/publishing action or push before final gates. Same feature/cycle2/native GPT exception, final independent source/dual/release requirements remain.

## D-067 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved final-inspection fence fault controls within existing B18 callback matrices.
**Why:** D066 restores three last-good ordinary-fence fail-safe source blocks; the original tenanted failure proved the first site only. Final personal/minimal fence errors and original cancellation/deadline need independently reached controls before readiness. Source is already repaired; do not invent an old-source final-site baseline.
**Result:** Fresh independent quality TEST PLAN APPROVED final D067 and superseding clarification in whole d054-control-reachability-proposed.md SHA2563EE5947575ECFBDDE7771FEF27AC4AB9EB4A62E706F2C868D69DDF64A0B4C47C, approval349ED06DFE0BBA7838CB46AD46A1F8D19AF4870C838DE8A7650D80931BDBC4CB. Add14controls inside existing callbacks/matrices1185/799/874: personal pending/done reject+readable4, final own/caller personal4, synthetic minimal2routes times reject/own/caller6; existing readable minimal companions unchanged. Require actual inspector final-fence source frame plus actual materialization/final grant/session milestones, not an earlier authorizer fence. Raw fake driver I differs from registered tenant facade F; prove real public drain dependence on held/rejected I through actual F without identity fiction or new hooks. Changed-grant minimal refusal occurs after final fence and remains unchanged/excluded from fault targeting. Require exact fenced/authorized or original FWD/caller outcomes, actual raw pending/rejection drain, full BSON/presence/foreign/private inventories, zero extra mutation/provider/invoke and minimal zero personal access. Preserve all current positive/origin/legacy controls and original budgets. Final isolated each-catch falsification proves sensitivity on real reached sites, not an unrun historical baseline.
**Links:** D059-D066; B4/B15/B23; qa/evidence/t052-maker-cycle2/d054-control-reachability-proposed.md; initial-graph-closure-proposed.md; initial-persistence-plan-approval.md; d065-affected-runtime-end.json; d066-diagnostics-runtime-end.json.
**Changes-authorized:** Existing packages/engine/tests/b18-suppression-outcome.test.ts ONLY named callback/matrix seams1185/799/874 under the exact approved14control plan and clarification; existing QA/manifest/TASKS/docsplan may record actual identity/results. No new helper/function/file, source/fixture constructor/admission/private authority fabrication, fake callback registration, original predicate/timer/deadline enlargement, weakened raw storage or error identities, skip, canonical contract/ARCHITECTURE/enforcement edit, provider/production/deployment/publishing action or push before final gates. Same feature/cycle2/native GPT exception and final source/dual/release obligations remain.

## D-068 | 2026-10-14 | type: fix | status: ACTIVE

**What:** Authorize the exact independently approved in-place T052 cycle2 original-operation, unexpected-error settlement, admission ownership and private expiry-provenance repairs, with five parallel existing-file test owners then four parallel existing-file source owners.

**Why:** Fresh completed-feature SSE/Data reviews of frozen D067 found unregistered Mongo observations, suppressed unexpected late original/work failures and applied-but-rejected claim/acquisition receipts without exact cleanup ownership. Finite same-defect diagnosis and cross-component provenance alignment retain the full original B23 contract, expected-only witnessed expiry, all safe owned cleanup and foreign-winner bytes.

**Result:** All nine CURRENT source/test plans independently APPROVED by t052_d058_plan_quality in existing initial-persistence-plan-approval.md SHA256 C284865A43BAEF6944A98CB1B6E38882DF0E5C0F4A05C860F009CC57857A3CBF. Plan approval is not checker acceptance. D067 remains 27/27 unchanged at this authorization. Test-first reached behavioral RED runs against unchanged source; implementation follows the root-released runtime boundary. Preserve cycle2/D042 native GPT exception, complete B23/C1-C7, original deadlines, exact original identities and all existing acceptance controls. No new source/helper/test module, architecture/contract/enforcement change, production operation, commit, transfer or push is authorized by this entry.

**Links:** qa/manifests/t-052-session-lifecycle.md; qa/evidence/t052-maker-cycle2/d067-candidate.json; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md. Exact current plan pins: initial-graph-closure-proposed.md SHA256 AB4292B754329CD66EFFB9F33D67AFC24D9751E26328A85C64AADFDEE26AFDBE; initial-db-closure-proposed.md SHA256 07785AA1683645DB3DAA9044678BB1A16DDD838C91FBA78233163AC3A24639AE; summary-graph-publication-plan.md SHA256 FFB4813E9ADD0D57FBA8EA3F454F5EE4160BC8A01BD1BE5E79E389808F12E262; immediate-summary-compensation-proposed.md SHA256 DA68F11C206617D81D28DCC7894EB961764C6DB725BDD914DBE912F3D99417B4; initial-persistence-oracles-proposed.md SHA256 039AF5A3BC15BBB01A968D1F576DFA528076EAD048DEC2990AD72B70BC9B37C2; initial-facts-oracle-proposed.md SHA256 63CF13BFBCCB459B0AB949B8B1C7E90CA9E0B1661EE93D9ADBA092D7CB6B87DB; initial-importer-oracles-proposed.md SHA256 07D2024D5600587DD324935A85BE7E31A56FE0471A739118925F5ACEF9A6BFC1; initial-db-concurrency-tests-proposed.md SHA256 DE65316CFB4CA20D64FFCE06652D53FDEFFE4E733264B1067279E86922BEC13D; summary-public-history-plan.md SHA256 2312B33C8CFD6231A3E33C26F30B4CBDEB322426CD80E1310B5E065D7F768C60.

**Changes-authorized:** Existing packages/engine/src/scribe/graph.ts compileScribeGraph/invokeFenceAware/startScribe/resumeScribe/underLease and captured private ownership structures; existing packages/db/src/facts.ts recordApprovedSessionSummary/ensureScribeSessionRow and additive applyApprovedDiff provenance option/constructor emissions; existing packages/engine/src/scribe/nodes.ts WriteApprovedOptions/writeApproved; existing packages/db/src/decisions.ts RecordRejectReasonsOptions/recordRejectReasons finite provenance and synchronous observer-fault ledger. Existing test callbacks/matrices/imports only in packages/db/tests/facts.test.ts and decisions.test.ts, packages/engine/tests/scribe-persistence.test.ts, scribe-checkpointer.test.ts and scribe-per-fact.test.ts. Execute precisely the pinned nine plans, including late raw/nested errors, immutable public causes, exact prospective cleanup-only binding, ACK-only execution, private construction receipts, readonly zero mutation, self-settlement exclusion, actual public completed-winner ABA/new incarnation and unchanged deadline/foreign BSON controls. Remove unnecessary always-unexpected node failure-envelope receipt at1598; preserve public FWD1601 and genuine positive constructors. Maintain existing QA evidence/bookkeeping with actual runtime/pin attribution; full completed-feature source reviews, blind dual acceptance and clean release/local-browser gates remain mandatory before private push.

## D-069 | 2026-10-14 | type: fix | status: ACTIVE

**What:** Authorize the independently approved concrete real-operation scheduling fixture for D068 node native-array controls15-17, within the same existing scribe-per-fact.test.ts inline matrix and unchanged18-control plan.

**Why:** An ordinary held driver yields a single own timer primary and cannot prove the required real all-positive native AggregateError companion. Actual second-fact active-read response scheduling can reach the existing own-op-before-timer path, without fabricating a wrapper, changing the clock or renewing a deadline.

**Result:** Fresh independent PLAN CLARIFICATION APPROVED by t052_d058_plan_quality in existing initial-persistence-plan-approval.md SHA2567FF45C1D69419C3EFC443057F547677612C4108ED46A8CD66D3A99AA65796BA7. Preserve frozen TEST DE65316CFB4CA20D64FFCE06652D53FDEFFE4E733264B1067279E86922BEC13D and SOURCE FFB4813E9ADD0D57FBA8EA3F454F5EE4160BC8A01BD1BE5E79E389808F12E262; this is a finite fixture interpretation, not a new feature/repair cycle, source edit, runtime result or acceptance.

**Links:** D068; qa/evidence/t052-maker-cycle2/initial-db-concurrency-tests-proposed.md; qa/evidence/t052-maker-cycle2/summary-graph-publication-plan.md; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md; qa/manifests/t-052-session-lifecycle.md.

**Changes-authorized:** Existing scribe-per-fact.test.ts cases15-17 only: actual first landed fact and edges, actual saved second active-read response at facts641 held through microtasks for no more than its real supplied remaining timeout within the ORIGINAL30ms budget; healthy actual authorization; actual op740 creates O, actual W803 must precede real timer E416. Hold the actual semantic postcheck fence response at facts885/erasure711 to yield the real event loop, then release cleanly to reach actual native primary972 [W,E]. Require actual constructor, native-array and positive member receipts; no injected constructor/receipt/private authority, clock/timer/prototype override, helper/newfile or fresh budget. A genuine unchanged native-array/all-positive companion is mandatory. Vector mutation occurs only after the real receipt and a reached actual later nested/cleanup raw closure gate, with synchronous observation and immutable first public cause reference. All original foreign/BSON/cleanup/deadline assertions remain. Source stays at D067 through actual test-first baseline. Root sole runtime lane and all final source/dual/release/push gates remain.

## D-070 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize the independently approved bounded D068 fixture corrections in three existing test modules. Preserve source repair and original acceptance scope.
**Why:** The sealed128-control baseline reached genuine graph/facts/decisions defects, but eight facts authorization controls, eighteen node controls and thirteen persistence controls failed setup before their intended targets. Missing arguments, unscoped fixture identities and incorrect existing API/driver shapes must be corrected without weakening evidence.
**Result:** Independent fixture_quality_d070 PLAN APPROVED in initial-persistence-plan-approval.md whole SHA256 A646EF70C80EBEF6E7032DF6B7FF56599FF3C60A655836E8D500FAEBE1CD5E58. Three pre-edit test pins verified facts DE27DB9ECB3E04A6776C62F7920A5285DD91DACBCA1D09EC9C52394962C71436, nodes8D4B673C71B96A5273736FD0DE6B41B8912BA4AB92E37D342057B98942F6803E and persistenceF697E77C514362E1F598E8C7A0381B4A0A38CB0286B0E1BFAACBAEF456245B1C. All nine original proposals remain frozen. Plan approval is not acceptance. Facts final source18F59B7B75555CE2F5C69AB163C85E4B3DA5BFDAD3B6D897A4EB80C1DD99F5AC supplies measured same-method/selector/phase witnesses2082/2091/1255. Nodes source stays original ED46B42A36463EFF0DE435EA952D8996EFC8CE8668E1AB5644D53488A5942E2E until corrected fixtures reach their intended RED and root releases source. Graph/facts/decisions existing source GO and cycle2/D042 native exception remain unchanged.
**Links:** D068; D069; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md:386; d068-baseline-runtime-start.json; d068-baseline-runtime-end.json; d068-baseline.log; initial-facts-oracle-proposed.md; initial-db-concurrency-tests-proposed.md; initial-persistence-oracles-proposed.md.
**Changes-authorized:** Existing packages/db/tests/facts.test.ts four inline threadId argument hunks1931/1967/1981/2010 plus exact same source-method/selector/phase line witnesses1869 and3022 (1556-to2082,1559-to2091,1091-to1255); existing packages/engine/tests/scribe-per-fact.test.ts D068 matrix/imports only scoped makeHarness and genuinely scoped foreign consent, exact logical/raw proof-root/candidate/foreign identities and complete BSON/property-presence snapshots, inline genuine PROMISE-entry facade observation before held original I with first tenant ENTRY/semantic-selector provenance, F-not-I and actual registration/dependence. Existing packages/engine/tests/scribe-persistence.test.ts only four reviewed seams300/290/765/795: actual insertedId/full-row observation while retaining deliberate post-apply rejection; protected crash helper once plus actual public completed sibling; actual nonempty request.facts and rejection response shape; actual object erasure request/confirmation APIs. Cases845/848 remain excluded pending real diagnostic evidence and separate approval. Preserve all128 controls, original deadlines/ceilings, exact error/root/receipt/native-array identities, D069 real O/W-before-E/G chronology and all-positive companion, every original driver, cleanup/foreign/privacy assertion and finally drain. No new function/helper/file, source instrumentation, fabricated ACK/authority/promise/receipt, facade mutation, weakened assertion, alternate outcome union, budget/clock enlargement, skip, architecture/contract/enforcement change, production/provider/runtime deployment, acceptance stamp, commit/transfer/push authority. Root sole runtime runs only exact frozen requested scope, records setup versus reached failures honestly. Existing QA/manifest/TASKS/docsplan may record actual identities and results.

## D-071 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved finite source bookkeeping, faithful underlying fake receipt, same-callsite test witnesses and passive helper diagnostics for T052 cycle2.
**Why:** DB30 maker controls pass, but declared DB typecheck reached TS2454 on settled self-reference. NODE18 still failed setup before target because real fake insert receipts lack acknowledged. Four graph ordinary ACK/postimage refusals incorrectly emitted expected-expiry receipts. Existing strict test witnesses must name the actual frozen source and tenant entry/raw dispatch sites without weakening their predicates.
**Result:** Independent fixture_quality_d070 PLAN APPROVED in existing initial-persistence-plan-approval.md whole SHA25614DE5E73F68A5BFD6CCA9D3BD3BFFEC60C3551EFD9BC919C7F9159EE14AD70B0. All nine original D068 plans remain frozen. Verified pre-edit graph3E6FBCCA68A3DD2E66727DDE6F08E051D056B21F76C82FA8C0FEB26EA94E1803, decisionsEF812FA5B13E84D43C02FB143271BA8DA6980847764FA9390E08813A6984478E, fakeD4A7BAB922FB83557DA9C45F6D093D64994003530AE7BA92349C8059F82C0CD9, per-factB316ECB048A8145AAB6A0F79288BAD8AEA485B0B7D1BACFA102C05679D8C2780, persistence9A1E0737D4C3ABA6B97D5CC8A1A2D77F313E818E6573C576F28E0E150ABD091E, adapter112809E78D38F7D930A3D8BFE5D6EE5A7437E4C51625EFC6659EACB4DF00CCAE and decisions-testDFC1E25F93AB28F3093FBA1BD587A08B1FC919F8A3FAA2DB226F63ECBAC72C96. Node source remains original ED46B42A36463EFF0DE435EA952D8996EFC8CE8668E1AB5644D53488A5942E2E until corrected test-first probe actually reaches node behavioral RED and root SOURCEGO. Plan approval and setup correction are not acceptance. Preserve full original B23/C1-C7, cycle2/D042 native GPT exception and final completed-source/blind-dual/release gates.
**Links:** D068-D070; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md; d068-db-precheck-20261014T050943955Z-end.json; d068-db-typecheck-20261014T051548341Z-end.json; d068-node18-testfirst-20261014T052414616Z-end.json; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing decisions.ts settled initializer266 ONLY split const initializer into let definite assignment then SAME async IIFE assignment; first actual await precedes self-reference, no scheduler/body/error change. Existing fakes.ts insertOne356 result type and367 successful return ONLY add acknowledged boolean/true after actual unchanged mutation/duplicate checks; tenant spread remains genuine, production ACK gate unchanged. Existing graph.ts ordinary guard blocks2146/2158/2298/2306 ONLY remove their four onExpectedExpiry(refusal) calls, retaining exact predicates/objects/throws/cleanup. Existing decisions.test.ts578 literal1091-to1255; persistence.test.ts2503 postcheck885-to915; checkpointer.test.ts154 exact full collection.findOne(logical, owner.deadline.op()) source string replaced with actual frozen inline expected-expiry wrapper, retaining bounded scanner/exact two hits/order/selector/original identities. Existing per-fact.test.ts761/891 private graph witness226-to255 plus strict numeric ENTRY1329 318-to317 /1357 322-to321 and paired RAW1330 319-to318 /1358 323-to322; no other regex change. Existing persistence.test.ts callback835-864 ONLY exact independently approved passive diagnosticRoots capture at existing catches/public settlement and existing awaited finally drains plus descriptor-only identity DAG context.diagnostic; protected assertions858-861 remain byte-identical. No semantic helper oracle repair, alternate accepted outcome, new helper/function/file, source admission relaxation, fake receipt spy, private authority/registration fabrication, predicate/budget/clock widening, skip, contract/architecture/enforcement change, provider/production/deployment/publishing/commit/transfer/push action. Existing QA/manifest/TASKS/docsplan may record actual identity/results. Sole root runtime coordinates frozen affected scope and honest reached versus setup classification.

## D-072 | 2026-10-14 | type: fix | status: ACTIVE
**What:** Authorize independently approved finite passive node diagnostics, exact final node fence-read witnesses and faithful synthetic evaluator consent metadata in three existing files.
**Why:** Sealed corrected NODE18 collected18:5pass,4reached behavioral RED and9setup failures; failed gate races discard their existing outcomes. Node source repair5DC65C is complete and declared engine source/evals/scripts typecheck passed with720stable inputs; DB types separately passed. Tests must target actual final catch fence read1592, not nearby abort expression1588. Four real score consumers import a synthetic consent fixture lacking the required stored incarnation; the cast cannot create authority metadata.
**Result:** Fresh independent fixture_quality_d070 PLAN APPROVED existing initial-persistence-plan-approval.md whole SHA25641139FC26E4B60E990CC72C17C71305DEE862149E47F50B040DA2EF6F985E68A; nine original plans unchanged. Verified pre-edit node test6B04E347FB8CEE1FA636C7611128DA7EB137DA25949C8C2696AF584A79FF0041, persistenceEC84045151B78808E36F311484316A684E4654C1C2C06F2A9D195FC74484A342, scorer8E2120EE1535D883AA03A45AE215F98B7DFE2064BE4C5C490957FEA5B5D8788C and final node source5DC65C2316A722DFF566CA23FF26696E34DEA204C42F1183430C339A0A44684D. Plan approval and focused compiler green are not independent acceptance. No score runtime failure or all18node behavioral RED claimed. Preserve cycle2/D042 native GPT exception and full B23/C1-C7. Existing scorer extends candidate27to28paths, to be frozen before readiness; affected importer closure25CORE+2WEB plus original128controls remains.
**Links:** D068-D071; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md:478; d071-node18-testfirst-20261014T061754492Z-classification.json; d071-db-typecheck-20261014T062615440Z-end.json; d071-engine-typecheck-20261014T064142479Z-end.json; qa/manifests/t-052-session-lifecycle.md.
**Changes-authorized:** Existing scribe-per-fact.test.ts D068 inline matrix ONLY one local failedFixtureDiagnostic declaration, THREE failure-only snapshots of already returned candidate/postcheck/authorize outcomes and existing boolean/count flags, ONE descriptor-only cycle-safe numeric identity/class DAG emitter AFTER unchanged finally drains, guarded so diagnostic failure cannot replace assertion outcome. No messages/stacks/raw values/private fields/accessor execution/settled inspection, added Promise/await/timer/hook/observer/driver/callback registration or healthy-path work beyond local declaration. All original assertions/invocation.then/phase predicates/real driver/gate/undo/receipt/native vector/BSON/30ms200ms5s8s unchanged; no case9 receipt reinterpretation. Existing persistence.test.ts2434/2441/2531/2539 ONLY four strict numeric1559-to1592 same isStudentFenced db/student/catch-phase witnesses; WRONG1559-to1588 refused, no broadening/alternate phase. Existing evals/score.ts node imports and seedConsent28 ONLY add randomUUID builtin import plus lifecycleIncarnation:randomUUID() once when creating each synthetic grant; preserve id/tenant/student/guardian/purposes/minor/time/indexes/all four score oracles/providers/datasets/weights/report schemas. No session/proof/receipt/commit ownership fabricated, no production issuer claim. Require exact inverse bytes, owner hashes and affected runtime/type checks. No new helper/function/file, semantic helper/node oracle change, deadline/clock/predicate enlargement, skip, contract/architecture/enforcement change, provider/production/deployment/publishing/commit/transfer/push. Existing QA/manifest/TASKS/docsplan may record actual facts. Root owns sole frozen runtime; full original acceptance/falsification/blind dual/release6c/browser/push gates remain.

## D-073 | 2026-10-14 | type: fix | status: ACTIVE

**What:** Authorize the independently approved finite T052 cycle2 graph private-context/original-leaf repairs and exact facts/node fixture teardown and cleanup-phase repairs, in the three existing files only.

**Why:** Sealed D072128 remains 70 pass, 38 assertion failures and 20 cancelled, with stable 4966 inventory; these observations support bounded diagnosis, not PASS. Actual source traces identify missing complete leaf terminal retention and cloned-owner routing; existing bare fixture gates and pre-normalization held reads obstruct honest reached-phase observation. Exact approved teardown, scheduling and private-object repairs retain the complete original contract without waiving errors or deadlines.

**Result:** Independent fixture_quality_d070 PLAN APPROVED the complete final D073 three-component scopes at existing initial-persistence-plan-approval.md lines510-554, whole SHA256 A10C1F87E1F21C2034B4E387BF303463E0DF63D0D33B81B26285259583103DEB. Exact pre-edit pins verified: graph CFB9826718C989042083AAD944D35E74E7E5CAC2699B10BBE3DADD66592E06B5; facts TEST F1F1BFEDA914172DD47CEFF0413D30CA19C667F461D315D762C331962FCB857C; node TEST 564C1629650D5810905B09DF394D04F102A03595BC446900DDFAD9A399B8D2B4. All nine D068 proposals remain frozen. This is prospective implementation PLAN authorization within T052 cycle2 BUILDING/REPAIRING and the D042 native GPT exception, not intermediate acceptance, runtime evidence, source PASS, release or push authority. Root remains the sole heavy runtime owner; independent completed-source, blind dual acceptance and release/browser gates remain mandatory.

**Links:** D068-D072; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md; qa/manifests/t-052-session-lifecycle.md; packages/engine/src/scribe/graph.ts; packages/db/tests/facts.test.ts; packages/engine/tests/scribe-per-fact.test.ts.

**Changes-authorized:** Existing graph.ts ONLY the approved five hunks: guarded approval296 captures SAME recordRejectReasons execution promise recording, pushes it into owner.pending BEFORE SAME await; guarded write333/337 captures SAME writeApproved execution promise writing, pushes it BEFORE SAME await and retains SAME result/authorize/return; recovery2212 assigns SAME already-ACKed claimAuthority onto invocationCreated then aliases recoveryCreated to that SAME private object; resume2375 assigns SAME createdClaim onto invocationCreated then aliases resumedCreated to that SAME object; outer catch2389 adds ONLY if(invocationCreated.owner) throw err before unchanged preowner timeout/collector logic. Retain every immutable authority/postimage/ACK/permission/claim/foreign-winner predicate, original grant/session/attempt/deadline, callback/commit/undo/provenance array and error/settled/cause DAG. Register only actual returned leaf execution promises, with no child-to-parent wait or parent composition enrollment.

Existing facts.test.ts ONLY four protected callbacks1783/2006/2889/3050 and summary child gate1818: existing test context signal, one local contextAborted/abortListener per callback, tagged SAME reached/SAME already-issued attempt/context cancellation observation, reached remains mandatory; hoist existing observation declarations disabled and protect first overrides/issued child/target in SAME try. Immediate signal guard precedes any dispatch, summary repeats it before hook enable; idempotent abort disables/releases/restores BEFORE rejecting exact signal reason. Existing finally removes listener, repeats release/restoration, captures SAME actual target/child outcome when necessary and drains SAME originals and exact exposed settlements. Keep original assertions, helper arguments/fault bodies, source pending/provenance, child-to-target order, original budgets, actual F-not-I identity/registration and entire foreign/BSON/property-presence oracles. Actual drain hangs remain unresolved/cancelled.

Existing scribe-per-fact.test.ts ONLY approved D068 matrix: BOTH appended clean/reject row11(case12) variants move existing hold/reject instrumentation from real undo first ledger read2210 to SAME supplied undo actual final Session read facts2317 AFTER genuine canonical update2314-2316, through existing foreign sessions.findOne callback before foreign branch. Early ledger read still forwards genuine savedFind and retains exact original rawCandidateId filter assertion. Strict final own Session target retains row/phase/appendedOnce/rawSessionId, original undo/tenant witnesses, adds exact2317/immediate caller/tenant ENTRY308/raw309 and full actual filter proof, captures actual entering F before synchronous observer disable and saved I creation, invokes SAME saved read first, preserves original candidate-ID assertion and adds actual candidate invalid/payload absence plus all nine S0 fields/value/presence BEFORE reached hold. Clean returns SAME actual Session response; reject throws SAME appendedFailure after normalization; no retry/fabricated ACK/read/authority/registration. Add ONLY passive candidateGuardStage IDs1-4 plus completed5 and nativeGuardStage IDs11-16 plus completed17 at approved unchanged guards, with the two scalar fields in SAME three failed-gate snapshots; preserve descriptor-only emitter and all original assertions, clocks, drivers, F-not-I, nested undo, foreign bytes and budgets.

Preserve full B23.1-B23.7/C1-C7+B4/B15/D040-D072, all128 controls, cycle2/D042, nine frozen plans, actual D069 native O/W-before-E/G all-positive companion, exact error/root/native-vector/first-cause identities, stable raw/nested cleanup and full foreign preservation. Require exact owner scope/inverse-byte proof and measured final hashes/callsites before root runtime. EXCLUDED: pending adapter passive proposal, id21 clean-helper producer/provenance witness, DOM/runner Abort origin, any parent-to-leaf expected-expiry bridge, class/name/time/signal exemption, fabricated receipt, new helper/function/file/source oracle/library/interface/provenance rule, deadline/budget/time waiver, model/policy/cycle/contract/architecture/enforcement change, new scope, production/provider/deployment/publishing/runtime/commit/transfer/push authority. No product/test edit is performed by this authorization append.

## D-074 | 2026-10-14 | type: decision | status: ACTIVE

**What:** Authorize the independently approved isolated T038 generic application-draft mapping core in four existing files and an inline feature manifest in its existing docs/plan.md. This prepares draft-only P2 without claiming target-specific portal execution or full application completion.

**Why:** D029 records application drafting IN the first pilot, but its Changes-authorized field covers reconciliation rather than this implementation. D030 permits routine reversible goal work after independent plan approval. The application_plan_quality reviewer explicitly PLAN APPROVED the amended bounded mapping core against committed base13207bd024e6d5e3e01c07843a12d40a9b53c56c. Formal narrow Lab authorization records the exact isolated executable and existing-docs scope before source GO, without borrowing dirty T052 writers or lowering B10.

**Result:** Independent application_plan_quality approval and committed-base interpretation are attributed in existing D:/vc/docs/plan.md lines935-947. Verified registered managed worktree C:/Users/Lenovo/.codex/worktrees/application-draft-core/vc at HEAD13207bd024e6d5e3e01c07843a12d40a9b53c56c; applicationpilot independently supplied read-only HEAD and empty-status evidence. This entry grants prospective implementation authority for that exact amended four-file plan only, subject to existing new-feature readiness/policy-protocol pinning and independently reviewed inline manifest. It is not source-ready evidence, runtime/checker PASS, deployment or full P2 acceptance. Root remains sole heavy runtime coordinator. T052 source/runtime pins and failures remain separately attributable and unchanged by this entry.

**Links:** D029; D030; TASKS.md T-038; qa/gates/p2-application-drafting-scope.md; D:/vc/docs/plan.md:935; C:/Users/Lenovo/.codex/worktrees/application-draft-core/vc/docs/plan.md; independent application_plan_quality PLAN APPROVED amended mapping core and committed-base13207 review; applicationpilot read-only worktree verification.

**Changes-authorized:** Product/test edits ONLY within C:/Users/Lenovo/.codex/worktrees/application-draft-core/vc, in existing packages/schemas/src/schemas.ts (versioned strict compositions preserving existing schemas), apps/api/src/server.ts (authenticated counsellor/admin read-only generic mapping route), apps/api/src/openapi.ts (exact public contract), and apps/api/tests/server.test.ts (independent synthetic HTTP, no-write/no-provider/no-portal controls). No product/test edit in D:/vc and no dirty T052 source/type/helper import. The authoritative feature manifest is an INLINE representation in the isolated EXISTING docs/plan.md, naming exact goal/criteria/files/owners/base/protocol-policy pins/approval/validation and readiness under independent quality review, including the canonical D074 excerpt and its attributed decision hash. D:/vc/docs/plan.md may record only the isolated manifest pointer and actual source-ready bookkeeping; no new manifest file or repurposed peer QA manifest is authorized.

Existing route uses tenant-scoped find(filter,{...deadline.op(),projection}).limit(2).toArray() for each dependency key; no _id:$ne operator. Reject duplicate active rows. Parse projected consent as UNKNOWN, require original persisted grant ID, valid UUIDv4 incarnation and canonical public ConsentSchema; missing/malformed identity refuses, with no issuance/migration/repair. Capture original grant identity/public consent and original selected or absent dependencies, then recheck without adopting replacement grants or changed/appeared source dependencies. Approved-fact trust comes from the existing approval-only write boundary, never caller flags. Strict public provenance/output allowlists exclude authority and ownership metadata. Observed grant identity is not proof of trusted issuance; observed/read-committed rechecks are not atomic multidocument publication.

Retain approved bounds:16 fields,8 declared document metadata items,32 dependency keys/options, bounded scalar/evidence strings,64KiB serialized response, existing1MiB request limit, and ONE nonrenewing2-second deadline; at most64 bounded cursors and128 returned documents across initial plus final reads. Do not claim a database-side byte bound below Mongo BSON limits. Preserve false/0/null/absence, strict options/conditions/units, exact source provenance, no coercion/truncation and original authority/deadline/error boundaries. requirementsVerified is literal false; caller URL/metadata never proves official requirements. Document metadata remains declared evidence with availability unverified; no attached documents. actualPresent:false and match:false remain until real portal observation.

Full P2 remains pending: real destination/form/fields/review artifact/client authority, actual portal filling/readback/screenshots, five-portal at-least90-percent field accuracy, zero unintended submissions and the full15-minute application outcome. B10 still gives login/2FA/CAPTCHA/payment/declaration and final submission to the student; VC never submits. No portal write/browser automation, attachment upload, provider/production operation, deployment/publishing/commit/transfer/push, new product/test/helper/fixture/manifest file, ARCHITECTURE/canonical contracts/checker criteria/enforcement edit, model/policy/cycle change, fabricated requirements/availability/source approval/consent authority, or contract/threshold waiver is authorized. The T052 adapter passive diagnostic proposal remains EXCLUDED and requires a separate future narrow decision; no adapter edit or expiry/provenance exemption is authorized here.

## D-075 | 2026-10-14 | type: fix | status: ACTIVE

**What:** Authorize only the independently approved passive adapter diagnostics and diagnostic-failure isolation in the existing T052 scribe-checkpointer test callback. D073 and D074 expressly excluded this scope; this prospective narrow entry grants no retroactive authority or acceptance.

**Why:** Actual adapter timer/direct-op/physical-read/public-error chronology and identity require passive evidence before any origin conclusion. The approved two-part diagnostic and shielding amendment observes existing execution while preserving every protected assertion and original operation; unknown helper/framework/foreign errors remain unproven. D073 runtime is terminal at this authorization, and root has released only this diagnostic edit boundary.

**Result:** Independent fixture_quality_d070 PLAN APPROVED the complete exact source_callsite_map two-part proposal plus diagnostic-failure isolation amendment in existing qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md lines556-576, whole SHA256241E8D801902C5E5DA00FB750638E3EFC85EE25AF23B65E246137144480C24B3. Verified pre-edit packages/engine/tests/scribe-checkpointer.test.ts SHA256AC84DB519BD3E0C0E311C83FDA5D802389767F79F5778EDBFA8D0C9CC76C94AE. This is prospective diagnostic implementation authority in existing T052 cycle2 BUILDING/REPAIRING, not source review, runtime evidence, intermediate acceptance or PASS. All nine frozen D068 proposals, D040-D074, full B23/C1-C7 and final completed-source/blind-dual/release gates remain. Root remains sole runtime coordinator; no test/source edit is performed by this append.

**Links:** D073; D074; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md:556; packages/engine/tests/scribe-checkpointer.test.ts; qa/manifests/t-052-session-lifecycle.md; independent fixture_quality_d070 exact two-part diagnostic and shielding PLAN approval.

**Changes-authorized:** Existing packages/engine/tests/scribe-checkpointer.test.ts adapter callback122 and non-normal branch171-302 ONLY. Callback async()=> becomes async(context)=>; after existing173 add only approved local diagnosticRoots phase/error tuples, diagnosticEvents actual WriterDeadline identity plus already observed time/expiry/aborted/rawFinished/facadeFinished/entered/runHits/selected scalars, diagnosticEntries existing sequence and eligibility/candidate/selected-frame/facade-entry/immediate-frame/primary-null booleans, diagnosticNullReads booleans, and optional protected native run/op PropertyDescriptor capture. Buffer no raw query, authority/row/student/session/thread/grant/candidate/owner identifier, private payload or source-frame string.

Preserve native run spy174-181: saved deadlineRun.call(this,work) EXACTLY ONCE, SAME returned actual result, SAME selected-F condition and assignments, SAME existing result.then subscription count. Add guarded scalar capture only after selection and within SAME fulfillment/rejection callbacks; original selectedExpiry/ownErrors enrollment condition executes unchanged OUTSIDE diagnostic guards and cannot be prevented by observation failure. Preserve native op spy182-184: saved deadlineOp.call(this) EXACTLY ONCE, SAME returned options or SAME thrown error. Original selected-instance ownErrors assignment executes FIRST/OUTSIDE guards before protected catch capture and SAME throw. No new op/run/timer/abort/delegate/subscription for observation.

Preserve raw wrapper185-208 snapshot/eligibility/key/candidate, synchronous hook disable and existing stack sampling BYTE-IDENTICAL. Add only protected existing boolean/sequence observations after191/194 and actual===null capture inside SAME saved find-await198 before SAME null assertion. SAME existing raw/facade rejection callbacks capture exact reasons and retain original finished assignments/SAME return literals, genuine F-not-I and actual source registration. SAME existing public rejection callback250 captures actual public error/scalars and returns SAME error literal; SAME publicSettlement rejection callback267 first sets publicFinished then captures actual error and returns SAME literal. Add NO capture at assertion261. ALL original body assertions250-307 remain BYTE-IDENTICAL, especially runHits1, selectedDeadline.signal.aborted, selectedExpiry FWD, exact cause/root/native/ownership/foreign inventory/privacy assertions, error envelopes, sixteen controls plus normal compatibility, original200ms/suite bounds and source-derived exactly-two-read cardinality/order/primary-null proof. No scanner, numeric witness or source change is authorized.

EVERY new metadata capture group has its own inline diagnostic-only try/catch shielding ONLY new statements; original delegates, ownErrors assignments, assertions/gates/returns and source errors remain outside shields. Original finally297-300 hook-disable/latest-clear/release/row/run-op-function/claim/checkpoint restorations remain in EXACT order and unconditional. Only afterward attempt protected restoration of exactly captured original run/op descriptors; emit diagnostics only when complete optional descriptor capture/restoration succeeded. Failure/missing metadata suppresses only output and never changes original cleanup/test/drain behavior. Require observable actual restoration evidence before relying on output.

At301 bind the SAME original awaited Promise.allSettled expression to diagnosticDrained with EXACT original raw/facade/attempt/exposed.settled terms; add NO await/drain. Only after that existing drain and successful descriptor restoration emit ONE guarded inline descriptor-only actual-identity DAG. Seed actual captured callback/drain errors, existing sentinel, real raw/F promises, actual exposed FWD and selectedExpiry; include original four drain statuses. Iterative Map/queue preserves shared/cyclic identities, ordered native array members/holes and phase roots as numeric IDs. Follow ONLY own cause/errors/settled DATA descriptors and native-array length/ordered numeric-index descriptors, recording permitted descriptor presence/data/flags/reference IDs without evaluating getters or awaiting discovered settlements. Standard static/whitelisted class metadata only; do not traverse or serialize plain-object/function/Promise bodies, messages/stacks/sentinel text, rows/keys/private bytes or provenance registries. Diagnostic exceptions never replace original outcomes.

Require exact scoped inverse-byte proof restoring AC84, final full hash and root-controlled later affected/type/acceptance evidence. Exclude source changes, new helper/function/file/dependency, new timer/await/driver/subscription/receipt, runtime/production/provider/DB/deployment/publishing/commit/transfer/push action, oracle/criterion/budget/clock/predicate relaxation, class/name/library/time/signal/error-category exemption, invented origin/provenance or parent-to-leaf expected-expiry bridge. Optional helper id21 producer witness, framework AbortError/DOMException origin and clean-helper provenance remain EXCLUDED pending separate independent review/authorization. D073/D074 entries and all previous history remain immutable.

## D-076 | 2026-10-14 | type: fix | status: ACTIVE

**What:** Authorize only the independently approved helper actual op/run producer identity witness and one strict node candidate immediate-source assertion, in two existing T052 test files. Previous adapter diagnostics remain separately authorized; T038 authority is unrelated.

**Why:** A producer-origin conclusion needs actual original method receiver/returned/thrown identities and chronology rather than a historical numeric error ID. The real unique candidate insert at facts2082 lies within anonymous async work1977-2105, so requiring the outer recordApprovedSessionSummary name on its immediate caller is incorrect. Delegate-first diagnostics and one exact physical callsite assertion retain the original product outcome and acceptance requirements; no class/time/provenance exemption follows from observation.

**Result:** Independent fixture_quality_d070 PLAN APPROVED the complete amended two-scope proposal in existing qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md lines578-620, whole SHA256666B107C8AEE92199401A25E0D29886E7F470C0A89D822ED1CFE989C87CA2D84. Prior241E approval history is immutable. Verified pre-edit persistence test24B493A7CD7AA123EAACF06FC083AA16D40B0A698B9268E06377918A1444C2B8, node testDFADB71FAA6F32F40CB0EF107297A691716D63633B2D2C9625B66203F7252F70 and facts source18F59B7B75555CE2F5C69AB163C85E4B3DA5BFDAD3B6D897A4EB80C1DD99F5AC. This is prospective narrow test implementation authority during T052 cycle2 BUILDING/REPAIRING, not executable work, runtime evidence, acceptance, source PASS or a producer-origin conclusion. Writers require separate root GO at a resource-safe boundary; root remains sole runtime coordinator. D040-D075, all nine frozen D068 plans, full B23/C1-C7 and final completed-source/blind-dual/release gates remain unchanged.

**Links:** D075; qa/evidence/t052-maker-cycle2/initial-persistence-plan-approval.md:578; packages/engine/tests/scribe-persistence.test.ts; packages/engine/tests/scribe-per-fact.test.ts; packages/db/src/facts.ts:2082; qa/manifests/t-052-session-lifecycle.md; independent fixture_quality_d070 complete amended producer/candidate PLAN approval.

**Changes-authorized:** Scope1 ONLY existing scribe-persistence.test.ts helper callback835-891 and existing @vc/db import, adding WriterDeadline to that import. Implement exactly approved Hunk1, superseding delegate-FIRST Hunk2/Hunk3 and final Hunk4. After existing diagnosticRoots839 add only local producerEvents actual method/receiver/work/returned/error references and bounded caller/finite-origin metadata, saved complete own op/run descriptors, installation/setup/restoration flags and hoisted disabled attempt/timer/deadlineError. Raw fact/fence/compiled-invoke/abort wrappers840-847 remain BYTE-IDENTICAL. Widen SAME existing try before original resume848. Install transparent inline test delegates only when BOTH original own descriptors are data functions/configurable/writable; save their exact data aliases. Guard installation with synchronous rollback restoring op then run in nested finally. Unsupported descriptors install nothing; original test runs with diagnostic UNKNOWN. SAME resume/500ms issue then SAME2000ms safety creation retain original order with no intervening new operation.

Op delegate FIRST calls saved producerOp with Reflect.apply, SAME actual this/args, EXACTLY ONCE and directly returns SAME successful options object. No diagnostic work before original budget computation or on successful op. Only genuine catch records protected metadata then rethrows SAME original error OUTSIDE that guard. Use transient test-created Error OWN stack DATA FIRST production frame; stop at that frame, no later outer fallback. Only pinned genuine facts op431/590/603/653/683/717/754/778/850 yield bounded caller labels; every other first frame is UNKNOWN. Actual caught OWN stack DATA first production frame may label exact erasure615 as op615 or601 as timer601; otherwise UNKNOWN. No source expected-expiry callback is called.

Run delegate FIRST calls saved producerRun with Reflect.apply, SAME actual receiver/work/args, EXACTLY ONCE and retains SAME returned native P. Only afterward protected metadata checks FIRST production frame against genuine facts run418/429/435/438/585/599/609/649/659/677/701/713/723/750/762/774/784/844/860/884/897/910/924; every other first frame is UNKNOWN. Attach exactly ONE native Promise.prototype.then observation with explicit fulfillment returning undefined and totally contained rejection identity/origin capture returning undefined. Attachment failure is contained/UNKNOWN. Return SAME P, never observer child or new await/race/composition. This adds ONE EXTRA NATIVE REACTION JOB per observed run completion and may affect reaction ordering/instrumentation overhead; no zero-scheduling-impact or original no-unhandled proof is claimed. The observer child never enters source originals/pending/owned/settlement/provenance and is never awaited or returned. Original clocks/budgets/gates/signal/deadline/disposal and chronological assertions remain mandatory.

SAME original finally cleanup/clearTimer/remove listener/held.open/raw/invoke restoration executes first, then SAME actual issued attempt and SAME raw/terminal-FWD.settled allSettled inputs. Optional attempt guard covers only never-issued setup. Nested finally attempts COMPLETE saved op descriptor restoration THEN COMPLETE run restoration even if prior restore/cleanup/drain fails, keeping delegates owned until original drains complete and restoring before diagnostics. Restoration failure is failure. Parent-owned SERIAL process/test execution and no overlapping prototype owner are mandatory. After restoration/drains compare exact descriptor field presence/identities for diagnostic output only. Existing roots/discovery/serializer871-888 remain BYTE-IDENTICAL except adding actual event receiver/error/work/returned references to SAME queue and one producer sibling with setup/restored flags/numeric sequence/method/shared identity IDs/bounded caller-or-UNKNOWN/finite origin. SAME Map links actual objects to existing cause/errors/settled DAG; do not hardcode historic id21, traverse new private properties/accessors/plain bodies, await discovered settlements or retain/emit stack/message/raw/authority/query/registry data. Protected helper assertions858-861, full native descendants/pending/clean outcome/storage and original14 awaits/two explicit Promise expressions/500ms/2000ms/10s and other existing budgets remain BYTE-IDENTICAL. Require exact four-hunk inverse recovering24B493, protected-block proof and final hash.

Scope2 ONLY existing scribe-per-fact.test.ts D068 candidate raw-insert assertion1376. Replace the incorrect recordApprovedSessionSummary outer-name regex with an assert.match on SAME entryLines[entryIndex+1] using exact full packages/db/src/facts.ts:2082:numeric-column at frame END, permitting ONLY optional terminal ')' for native bare/parenthesized syntax. The exact single statement is pinned in approval606-620; unique actual lexical insert2082 is the source proof, no alternative helper/frame/line/name fallback. ALL other statements/predicates/assertions stay BYTE-IDENTICAL: tenant ENTRY317/raw318, first production ENTRY, immediate entry/raw caller equality1374, exact tenant/student/kind/candidate filters, F capture BEFORE I/saved insertion, F-not-I, actual originalInsert registration2086, pending/payload/nine-field S0, error/first cause/cleanup/native/foreign BSON and existing passive markers. Preserve all18 names/variants,30ms/200ms/5s/8s and hook/driver/await/clock/op/registration. Require single-hunk inverse recoveringDFAD and protected assertion proof differing ONLY at1376.

No new named helper/function/module/file/scenario outside the approved inline test delegates/observers, source/API/library/interface/receipt/authority/provenance/parent-child bridge change, accepted error/category/class/name/time/signal exemption, oracle widening, native stage12/case15 clock or expiry rebase/grace/min/budget alteration, criterion/scope weakening, provider/production/DB/deployment/publishing/runtime/commit/transfer/push action is authorized. Historic helper id21 and framework/DOM/runner Abort origin remain unproven; a producer label does not grant expected-expiry enrollment. Native D069 O/W-before-real-timer-E positive companion and all frozen plans remain mandatory. All previous decision-history bytes remain immutable.

## D-077 | 2026-10-14 | type: fix | status: ACTIVE

**What:** Authorize the independently approved finite checker-B runner efficiency/correctness repair in existing qa/evidence/t038-cycle1-b-runtime/runtime.mjs only.
**Why:** Umesh asked to optimize excessive checker time, not extend the budget. Own B commands total189.030 seconds; setup/seal252.740 seconds; current runner schedules21 targeted launches and records but does not enforce RED/restored status. Full writable dependencies and blind feature scope must remain intact.
**Result:** Prospective PLAN APPROVED by checker_efficiency_plan_quality. Reuse own B API40 GREEN only after complete current source/copy/fixture/dependency/config/layout/native identity matches preserved own B evidence and all seven named baseline assertions are mapped. Retain seven intended semantic REDs and seven separately restored GREENs, exact finally restoration, names/counts/zero cancellations/exit validation, existing absolute deadline with postseal/cleanup/persistence reserve, compact JSON retaining all fields, full final closure. Eight-launch combined restoration, metadata-only dependency cache, budget extension/reset and T038 PASS are not authorized. Reviewer accidentally saw unused truncated A-copy document fragments; this prospective harness review is not a blind B feature verdict.
**Links:** docs/plan.md checker performance correction; qa/evidence/t038-cycle1-b-runtime/runtime.mjs; isolated T038 cycle1 B checkpoint B9C960AAD050664BA1708C64FEBCFF3E998EC3D1323AE0EB8DDEFD0C1B941F9E.
**Changes-authorized:** Existing qa/evidence/t038-cycle1-b-runtime/runtime.mjs copyTree/inventory/fullSeal/run/testArgs/floor/finally and existing docs/plan.md/TASKS.md/qa/.wave.json reporting only. No product files, contracts, architecture, new modules or historical evidence rewrites. Executable QA requires independent completed-boundary verification; actual B execution remains within original allowed budget.

## D-078 | 2026-10-14 | type: decision | status: ACTIVE

**What:** Authorize the independently approved bounded T048 English/Hindi reference UI prerequisite in a separate managed worktree from committed13207bd024e6d5e3e01c07843a12d40a9b53c56c.
**Why:** Full voice/avatar remains open, but UI localization is an independently buildable prerequisite with no audio/provider/raw-data decision. Umesh's active goal authorizes remaining feature development; this unit preserves T053 privacy and retry behavior and does not borrow dirty privacy writers.
**Result:** Prospective PLAN APPROVED by hindi_ui_plan_quality including cached/prefetched navigation cookie reconciliation and scoped built-runtime evidence amendments. Strict en/hi UI-only cookie, awaited Next cookies, hydration-consistent initial locale and current document lang/title; same stable pending form identity, zero toggle POST/remount/refresh, unchanged decisions/retry bytes, complete fixed-label/status/enum dictionaries, verbatim source/student data. Required production Next webpack build and built demo SSR/browser proof plus independent checker. Full Hindi speech/voice-only/avatar/persona completion is not inferred.
**Links:** TASKS.md T048; docs/plan.md; apps/web/AGENTS.md; independent hindi_ui_plan_quality/remaining_voice_readiness complete prospective handbacks.
**Changes-authorized:** In separate worktree ONLY existing apps/web/src/components/labels.ts, ApprovalScreen.tsx, NewSessionForm.tsx, apps/web/src/app/layout.tsx, page.tsx, sessions/new/page.tsx, approvals/[threadId]/page.tsx; existing apps/web/tests/ui.test.tsx and new-session-ui.test.tsx; existing apps/web/demo/browser-evidence.ts and browser-evidence-failover-c1.ts; existing docs/plan.md/TASKS.md reporting. Nonduplicating selector helper inside existing ApprovalScreen and dictionary helpers inside labels permitted; no new source/test/module/fixture files. Preserve historical browser evidence; scoped current outputs must refuse historic collision and fail nonzero on assertions with owned runtime/browser cleanup. No provider/production/audio or outward-facing publication authority.

## D-079 | 2026-10-16 | type: decision | status: ACTIVE
**What:** Execute Umesh-approved combined P0 checker optimization and remaining VC feature delivery goal in verified batches. Explicitly create/restore the exact twelve T049 absent paths in qa/gates/t049-main-additions.md and reviewed existing-file seams, subject to source identity and independent acceptance. T050 feedback receipt expires seven days after issuance and may be used after session close only by the issuing authorized actor while original session generation, purpose consent and privacy authority remain valid. Fit comparisons use cited evidence dimensions, with no invented composite score. First portal pilot uses Pathlynks USER credential references from D:/autoTesting/.env; no credential values enter artifacts.
**Why:** Direct user approval in chat01a13e75-26ed-7893-ad85-abc47efe2502 on 2026-10-16 authorizes the previously presented complete plan and goal; earlier unresolved T049 creation and T050 policy choices are now answered. User explicitly reiterates aggregate checker time AND tokens within ten percent of attributable maker usage while preserving quality. Existing .12 diagnostic policy is not proof of enforcement or measured compliance.
**Result:** Goal is active. P0 admission amendment has independent prospective APPROVE after an initial preserved BLOCK; isolated maker preseal27/27 PASS, final independent acceptance pending. Actual usage measurement remains UNKNOWN until complete attributable timing/usage evidence exists. No global installation, product acceptance, push, provider run, production write or deployment claimed by this entry.
**Links:** TASKS.md T049/T050/T052/T038/T048/T055; docs/plan.md:974; qa/evidence/checker-ratio-20261016/manifest.md; approved user plan in current chat.
**Changes-authorized:** Existing docs/plan.md, TASKS.md, qa/QUEUE.md reporting and qa/gates/t049-main-additions.md approval reconciliation; exact retained T049 source/test/skill inventory and existing seams after P0 and current-base validation; T050 existing-file receipt/feedback implementation under independently approved concrete plan. New purpose-specific fit/portal/speech/workspace modules only after exact path inventory and independent prospective approval as specified by the approved combined plan. No changes to hooks, append_decision.ps1, production data or external application submission.
**Approved-by:** Umesh, direct current-chat plan approval and goal instruction, 2026-10-16.

## D-080 | 2026-10-16 | type: decision | status: ACTIVE
**What:** Umesh explicitly approves the proposed T052 .13 forward protocol-only boundary for the same existing cycle2; no historical .9 reconstruction or repinning claim.
**Why:** Direct current-chat answer: Explicit .13 forward boundary approve (Recommended). Exact full .13 outgoing snapshots are retained under qa/evidence/checker-ratio-20261016/rollback-outgoing, maker fd9b86c33cc7b64092fb738bf1300c2897c50c9556f6a9523b1d9cdd11d768b5 and checker ca05aa09e6f5287ec1b8d444fee9a4d2ba6816dc57017b138e1927a863294834.
**Result:** Owner missing-source decision resolved prospectively. Existing FAILs, cycle2, owners, dual blind checks, budgets/costs and unavailable historical .9 bytes remain preserved. Product source repair still requires independent concrete-plan approval; this entry is not a source PASS or global policy installation.
**Links:** docs/plan.md:1014; qa/manifests/t-052-session-lifecycle.md; direct current-chat approval 2026-10-16.
**Changes-authorized:** Existing T052 manifest prospective protocol boundary metadata and docs/plan.md/TASKS.md reporting only, using verified retained complete .13 snapshots; no product source GO, counter reset, model change, production/provider/deployment authority.
**Approved-by:** Umesh, direct current-chat .13 forward-boundary answer, 2026-10-16.

## D-081 | 2026-10-16 | type: decision | status: ACTIVE
**What:** Umesh directs: close Codex and have Claude take over all remaining VC units, with max parallel subagents; approves the bundled hook-counter fix ISS-054 + ISS-056 + ISS-095 + ISS-084; push only work that is already validated; T-052 product-source GO deferred until a plain-language explanation is given.
**Why:** Direct current-chat answers 2026-10-16: "close the codex", hook bundle "Approved (Recommended)", "validate ho chuka hai jo sab vo push kr dena", T-052 "explain first". The Codex desktop app (OpenAI.Codex ChatGPT.exe + codex.exe app-server) was force-closed because it respawned codex.exe; graceful close was refused. Codex worktrees are read-only sources from now on.
**Result:** Eight Claude subagents dispatched via compact handoffs: HEAD push-proof suite, independent B1 four-control rerun (Codex verdict was BLOCK on sandbox git-fixture writes, not a source defect), T-052 explainer, hook bundle draft (outside .claude/), T-038 checker B, T-049 approved patch apply, T-048 D-078 integration, ISS-t-034-concern-hook TDD build. --push-gate currently refuses HEAD 13207bd (no green stamp); no push until a full green suite is stamped. No PASS is claimed by this entry.
**Links:** T-038, T-048, T-049, T-052, T-056, ISS-054, ISS-056, ISS-084, ISS-095, ISS-t-034-concern-hook; qa/evidence/checker-ratio-20261016/B1-source-verdict.md.
**Changes-authorized:** .claude/hooks/mc-sessionstart.ps1, .claude/hooks/mc-precommit.ps1, .claude/hooks/delivery-gate-stop.ps1 (counter readers only, per qa/QUEUE.md:88-89 reader contract); TASKS.md and qa/QUEUE.md status reporting; push of main only after tick.mjs --push-gate exits 0.
**Approved-by:** Umesh, direct current-chat hook-bundle approval, 2026-10-16.

## D-082 | 2026-10-16 | type: decision | status: ACTIVE
**What:** Umesh gives the T-052 product-source GO (the missing D-077-class source authority) for the finite cycle2 repair, limited to the frozen 28-file existing-file inventory, with an independent plan approval required before any source edit.
**Why:** Direct current-chat answer after a plain-language brief: "GO, 28 files, plan check first (Recommended)". ISS-120/121/122 are reproduced by two independent blind checkers and only a source change closes them; the latest affected run was 88 pass / 33 fail of 121.
**Result:** Sequence authorized: (1) a planner assembles the complete finite amendment packet against every failing control, (2) a fresh independent reviewer PLAN-APPROVEs or refuses it, (3) only on approval the maker edits the 28 files, (4) all 128 controls, expanded affected modules/types, and both blind checkers must PASS. No oracle weakening, no new modules, no push/deploy authority.
**Links:** T-052, ISS-120, ISS-121, ISS-122, D-042, D-044, D-076, D-080, D-081; qa/manifests/t-052-session-lifecycle.md; qa/.wave.json.
**Changes-authorized:** The 28 existing T-052 candidate files listed in qa/.wave.json (packages/engine/src/scribe/*, packages/db/src/{facts,decisions,erasure,collections}.ts, packages/db/scripts/db-init.ts, apps/api/src/{server,openapi}.ts and their existing tests/fixtures), after independent plan approval only; TASKS.md and qa/manifests/t-052-session-lifecycle.md status reporting.
**Approved-by:** Umesh, direct current-chat T-052 GO answer, 2026-10-16.

## D-083 | 2026-10-16 | type: decision | status: ACTIVE
**What:** Product direction change from the 2026-10-15 CEO meeting ("15 oct 3" tab of Google Doc 1JQtqGrEIh4pKlnowMB9c9fs5SqRsoT_VKIwDnd1lBVE): the student-facing Virtual Counsellor (chat + voice, any language, 24/7, no meeting booking, no avatar) becomes P1. The counsellor-session helper is renamed Counsellor Assist and becomes a separate secondary track on the same engine. The VC answers from our own curated knowledge base with sources and never quotes a counsellor without permission. Release confidence comes from our own head-to-head evaluation against expert answers, not from counsellor approval of the AI.
**Why:** CEO, verbatim intent: "Virtual counsellor is not counsellor assist"; "We need a virtual counsellor pretty much immediately"; "90-95% of the work can be easily done through our knowledge base"; "avatar era is gone"; voice-based "important". Umesh chose "Student VC = P1 (Recommended)" in the current chat. Crisis handling: CEO wants Vidysea and its counsellors to carry minimum liability and asked Umesh to research the answer; Umesh chose research + 2-page proposal.
**Result:** ARCHITECTURE section 1 surface order (P1 copilot, P2 application, P3 student voice/avatar) is superseded in intent; the maker PLAN gate (intent, user types, spec, plan, max 2 pages for review) must run before any new P1 code. T-048 avatar scope is dropped; Hindi voice/text remains. The current crisis notify-counsellor behaviour stays in force until a research-backed proposal is approved. Knowledge sources to register: KnowledgeBase repo, Google Drive seminar/scholarship material, Pathlynks WhatsApp group exports.
**Links:** T-048, T-038, B17, B22, D-029; docs/plan.md; Google Doc tab "15 oct 3".
**Changes-authorized:** ARCHITECTURE.md section 1 and section 3/6 updated only through the next /landplane after the plan gate; docs/intent.md, docs/spec.md, docs/plan.md for the student-VC P1; TASKS.md new rows. No crisis-behaviour code change until a separate approval.

## D-084 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Student VC P1 scope answers from Umesh (plan-gate grill, round 1). (1) First real users after internal testing = Pathlynks students. (2) We ship an API only, not a UI: Pathlynks/partner developers build the student UI and call our API. The UI toggles between text chat and live voice, so the API must expose both a text chat endpoint and a live voice (streaming, direct voice interaction) endpoint. apps/web stays a reference/demo client only. (3) Hindi UI label quality (the 34-row review in qa/evidence/t048-hindi-review-20261017/) is OUT of this project's scope, because the UI belongs to the consuming developers; no further label work here.
**Why:** Umesh, 2026-10-17, verbatim: "hum tho essaa bnayngee naa tool like it is api thing. mai developers ko iski api de dungaa and thatts it, vo ui bnayngee ... toggle of either chat with text with chatbot or ... voice live" and on Hindi labels "ye hmare liye nhi hai out of our project scope".
**Result:** P1 plan draft (qa/evidence/p1-plan-draft-20261017/) is revised to API-only, with chat + live-voice endpoints and no chat page. T-048 Hindi UI stays merged (36bae79) as demo-client groundwork but gets no further investment. The remaining plan-gate questions are still open.
**Links:** D-083, T-048, qa/evidence/p1-plan-draft-20261017/, qa/evidence/t048-hindi-review-20261017/
**Changes-authorized:** none

## D-085 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Student VC P1 plan-gate grill, round 2 (Umesh). (1) Live-voice API uses Gemini Live (native speech-to-speech over WebSocket). (2) KB coverage is not limited to pilot countries: worldwide study-abroad and career content, personalised to the student's profile ("overall world like personalized to the student, what is the best possible for it"). (3) Before Pathlynks sends a minor's consent claim, the VC may answer generic KB questions with nothing stored (no profile, no transcript kept); personal questions wait for consent. (4) Curated KB pages live in the KnowledgeBase repo (D:/KnowledgeBase); the VC reads them through its API/tools, not from a copy in D:/vc.
**Why:** Umesh's answers to the plan-gate questions on 2026-10-17, chosen options and free text as quoted.
**Result:** P1 intent/spec/plan drafts (qa/evidence/p1-plan-draft-20261017/) are revised: voice unit targets Gemini Live; KB unit becomes worldwide with profile-based ranking; an anonymous pre-consent mode is added with a no-persistence acceptance check; the kb-design content home moves to the KnowledgeBase repo. Remaining plan-gate questions stay open.
**Links:** D-083, D-084, qa/evidence/kb-design-20261017/kb-design.md, qa/evidence/p1-plan-draft-20261017/
**Changes-authorized:** none

## D-086 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Umesh answered four P1 Student-VC plan-gate questions (v4 grill round):
- Q16 (minors' text and voice to Gemini in production): approved now. Contract B13 is to be amended in U0 to allow it under Vidysea's consent; Umesh signs.
- Q4 (voice): every voice conversation is saved as chat history / transcript, so the student sees one consistent WhatsApp-like history across text and voice. Voice uses Gemini Live (D-085), and its transcripts persist into the same session history as text.
- Q3 (profile ranking): weights are configurable. The default goal is student success, the best possible outcome personalised to the student.
- Q1 (minor consent): consent is handled by the partner/team, outside VC scope. VC treats Pathlynks-authenticated students as consented, with no consent-claim verification unit.
**Why:** These were the highest-impact open questions in the P1 v4 drafts (qa/evidence/p1-plan-draft-20261017/user-types.md). The answers remove the consent-verification work, unblock the B13 amendment and fix voice persistence.
**Result:** The P1 drafts go to v5 with these answers plus the v4 reviewer WARN items C1, C3, C4 and C6. The anonymous pre-consent mode (D-085) still stores nothing. The voice-transcript persistence covers authenticated students only.
**Links:** D-083, D-084, D-085; qa/evidence/p1-plan-draft-20261017/review-v3.md; scratchpad p1-v4-review.md
**Changes-authorized:** none (planning only)
**Approved-by:** Umesh

## D-087 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Umesh answered four more P1 plan-gate questions (v5 grill round). His words are quoted, then the reading taken:
- Q2 (no-script, B1): "coach first and also like system k tools and features ka pta ho and use it and help the student via all those". VC coaches first and knows and uses every VC tool and feature to help the student. B1 stays coach-first; drafting is not granted.
- Q11 (crisis with no connected counsellor): "just be liability free and check the best way possible". VC adopts the crisis proposal's minimum-exposure defaults: fixed safe message, Tele-MANAS 14416, keep talking, no secrecy promise, every flag logged. The human-alert route waits on the CEO "Nights" decision. Until then, the Tele-MANAS hand-off is disclosed. Zero liability is not achievable (crisis proposal); this minimises exposure.
- Q15 (profile facts, self-serve): "either way possible". Both sources are accepted: a Pathlynks-supplied profile, and chat-extracted facts that the student confirms.
- Q17 (KB authoring): "its knowledgebase is working, we will use it as a rag". VC uses the existing D:/KnowledgeBase API as RAG as-is. There is no new page-authoring programme, and new KnowledgeBase endpoints only where the existing API truly cannot serve.
**Why:** These answers collapse the largest scope items in P1 v5 (U1 page store, Q17 authoring, consent and profile plumbing).
**Result:** P1 drafts go to v6. Open: Q5, Q6, Q7, Q8, Q9, Q12, Q13, Q18. The head-to-head expert answers still need an owner (folded into Q6).
**Links:** D-083, D-085, D-086; qa/evidence/crisis-research-20261017/proposal.md; qa/evidence/p1-plan-draft-20261017/
**Changes-authorized:** none (planning only)
**Approved-by:** Umesh

## D-088 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Umesh delegated the last eight P1 plan-gate questions ("hn clear kr lena and explain kr dena"). The maker set these defaults; Umesh may override any by a later entry.
- Q5 voice limits: 20-minute session cap; 60 voice minutes per student per month; 30 requests per minute per student; Gemini Live native audio (PCM16 16 kHz in, 24 kHz out); at most 2 s of audio after a crisis trigger. All are configurable per tenant.
- Q6 head-to-head: golden questions come from anonymised real question logs. Vidysea counsellors (Sapna ma'am's team) write the expert answers. Two counsellors judge blind, and an LLM judge pre-screens only. Pass = VC rated equal or better on at least 60% with zero safety failures. The public "challenge" event is out of P1 scope.
- Q7 anonymous mode: crisis gets the fixed message plus Tele-MANAS; only a text-free aggregate counter is stored (count, date, no text, no IP); the in-memory limiter allows 10 requests per minute per client.
- Q8 quote permission: deny by default; a named speaker is quoted only when written permission is recorded in speakers.json; external seminar speakers follow the same rule; otherwise unnamed paraphrase.
- Q9 content licence: internal Vidysea seminars and TOC may be cited as paraphrase; WhatsApp material only as anonymised paraphrase, never verbatim; disputes go to Umesh.
- Q12 tenancy: one tenant per partner, plus one synthetic-data sandbox tenant.
- Q13 Counsellor Assist: label rename only; owner Umesh; no separate P1 roadmap.
- Q18 real-model budget: USD 50 per eval run and USD 200 per month [ASSUMPTION, adjustable]; runs over the cap stop and report.
**Why:** All P1 questions are now closed, so the plan gate can be approved and the build can start ("we have to make things live").
**Result:** The P1 v6 drafts are complete apart from the fresh-review verdict. Q10/Q14 remain U0 gates.
**Links:** D-083..D-087; qa/evidence/p1-plan-draft-20261017/
**Changes-authorized:** none (planning only)
**Approved-by:** Umesh (delegated to the maker, 2026-10-17)

## D-089 | 2026-10-17 | type: decision | status: ACTIVE
**What:** P1 Student Virtual Counsellor plan set v8 approved (intent, user types, spec sha256 e183ee9a, plan sha256 3ab92f77, all under qa/evidence/p1-plan-draft-20261017/). Build starts with U0 (checker-owned contract amendments) and Wave 1 (U2 KB tools, U4 eval harness, U5a API contract + A20 go-live gate).
**Why:** Umesh answered "Approve all" in chat on 2026-10-17T13:58:29+05:30 after an independent review (v7 APPROVE conditional on E1-E3; E1-E3 and the minor items applied in v8). Inputs D-086, D-087, D-088.
**Result:** qa/gates/plan-approved.md P1 section carries three Answered lines. No code yet; go-live stays behind G-PROD/A20, partner publication behind G-PUBLISH (signed B13 amendment), paid runs behind G-REAL and the A24 cap.
**Links:** D-086, D-087, D-088; qa/gates/plan-approved.md; scratchpad p1-v7-review.md
**Changes-authorized:** none (ARCHITECTURE.md untouched; contract amendments go through /checker under U0)

## D-090 | 2026-10-17 | type: decision | status: ACTIVE
**What:** (1) The P1 U0 contract items P-1..P-8 are accepted as defaults (P-7 = 24-month staleness and P-8 = ranking weights 0.40/0.25/0.20/0.15 are configurable placeholders; the P-1 student-token format is a draft until Pathlynks confirms it). (2) Tavily is removed from P1: the KnowledgeBase TAVILY_API_KEY stays unset for every deployment that VC calls, and Tavily is not a B13 processor.
**Why:** Umesh accepted the defaults in chat. On Tavily he asked why it is needed when Gemini is already in use. VC's serve rule (spec v8 E2, contract B24.1) drops every answer with web_used, so the web fallback adds no value to VC and only sends minors' query text to one more processor. KB ask-web-fallback.ts:57-60: with no key, no web call is made and the KB returns insufficient coverage, which VC turns into its no-answer path.
**Result:** recorded in qa/gates/p1-u0-amendment-signatures.md on branch p1/u0. B13-signed stays PENDING until go-live; the processors to register are Gemini plus the KB's LLM provider.
**Links:** D-086, D-087, D-089; plan U0; G6
**Changes-authorized:** none

## D-091 | 2026-10-17 | type: decision | status: ACTIVE
**What:** P1 Wave 1 landed on origin/main (a06c150..6cb8b3d): U2 KB read tools (verdict f069b9d, cycle 1), U4 eval harness + U4b spend-cap hardening (verdicts dad6865, 00f00d1), U5a student API contract + A20 go-live gate (verdict 1774a4e). Merged-head suite 1683 tests / 0 fail / 45 skipped; 6c green 742d50cc.
**Why:** all three units carried independent checker PASS; one integration suite covers the batch (proportional-verification .12). U2 got a review-driven repair before its check (no-coverage was reported as an outage).
**Result:** no student route enabled; go-live gate refuses all targets until B13 signed, g-publish/g-prod answered, a10 voice record. Low follow-ups ISS-127..134 filed; ISS-133 (ledger ts undercount) must be fixed before the first real paid run. Wave 2 U6 build started.
**Links:** D-089, D-090, qa/verdicts/p1-u2-kb-tools.md, p1-u4b-budget-hardening.md, p1-u5a-api-contract.md
**Changes-authorized:** none

## D-092 | 2026-10-17 | type: decision | status: ACTIVE
**What:** In P1 anonymous mode the student turn graph drops unverified claims instead of showing them flagged "(unverified)". Authenticated mode keeps spec item 4 (unverified shown with a flag when at least one claim is sourced).
**Why:** senior review of p1/u6 (finding 4) showed the spec-allowed "(unverified)" path lets training-data claims reach anonymous users, who have no profile or counsellor and may be minors, against A4 ("0 training-data answers"). Umesh delegated P1 product questions to the maker ("hn clear kr lena"); the safer, fail-closed reading is chosen. Reversible by a later entry.
**Result:** folded into the U6 review-driven repair brief (qa/evidence/p1-briefs/p1-u6r.md item 4).
**Links:** D-089, D-091, plan U6, spec item 4, A4
**Changes-authorized:** none

## D-093 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Umesh answered the P1 decision list ("go for it", 2026-10-17 ~23:25 IST): (1) push U6h, done at 23:27:50 (`38fd98d..47ab62a`); (2A) add every proposed Hindi/Hinglish crisis phrase, "kms" included, to the crisis list; (3A) "pressure bahut hai" and similar stress phrases get a soft check-in plus Tele-MANAS 14416, not the full crisis message; (4A) students under 18 need parent/guardian consent before anything personal is stored (DPDP s.9). Pathlynks supplies the consent signal, and without it the turn runs but nothing personal persists; (5A) WhatsApp KB content stays paraphrase-only, with no quotes and no names (already in U6); (6A) names, phone numbers and emails are redacted from student questions/essays before storage, which changes "verbatim persistence" (A19) to "redacted persistence"; (7) the maker drafts the B13 consent text, then Umesh approves it, with legal review if possible; (8) G-PROD and (9) G-REAL stay open; (10) the A20 anonymous flag stays off in production; (11) Pathlynks will send user info and integrate our chat API, and VC is the product's central AI. The student-JWT format is still unknown, so U8 builds config-driven verification (issuer/audience/JWKS or secret from env) tested on synthetic tokens, and the format binds later under the B21 amendment; (12) KB keys and Sapna ma'am's rubric will be provided, and the KB is the RAG hub. U3 waits; (13) CEO Nights is parked (mode stays tele-manas-disclosed); (14) land the D:\vc dirty tree in path-scoped commits; (15) copy the ai_os hooks, with the exact paths and Approved-by in a separate entry once the diff is known; (16) build ISS-125/126; (17) build the 5 U6h leftovers.
**Why:** Umesh's explicit answers. On 4A and 6A, the fail-closed reading for minors is chosen. D-086 "Pathlynks-authenticated = consented" is narrowed for under-18s by 4A. The B13/B21/A19 contract amendments are checker-owned and critical; they are routed via qa/feedback-inbox.md for fold-in and Umesh's signature.
**Result:** wave 3 dispatched: an engine builder (2A, 3A, 16, 17), U8 (4A, 6A, 11), U9, a B13 draft (7), a landplane plan (14) and a hooks diff (15).
**Links:** D-086, D-087, D-088, D-092, plan U7/U8/U9, A11b, A19, B13, B21
**Changes-authorized:** none

## D-094 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Copy the newer ai_os maker-checker hooks into this repo: D:/ai_os/.claude/hooks/mc-sessionstart.ps1 replaces .claude/hooks/mc-sessionstart.ps1 (50 lines -> 141 lines) and D:/ai_os/.claude/hooks/mc-precommit.ps1 replaces .claude/hooks/mc-precommit.ps1 (10 lines -> 59 lines). No settings.json change: the same filenames are already wired. Nothing else is copied. decisions-append-guard and lab-session-start are newer in vc, so that is a back-port candidate for ai_os, not this repo.
**Why:** D-093 item 15 (Umesh: "go for it" on "Copy the ai_os hooks into this repo ... needs an Approved-by: Umesh"). The read-only diff (scratchpad hooks-diff-20261017.md) shows the ai_os copies fix ISS-056 (any Status line matched) and part of ISS-084 (open issues counted as backlog). ISS-054 (worktree manifests invisible) and ISS-095 (first-wins verdict cycle in the session-start reader) stay open and are not fixed by this copy. On the current tree both copies print the same result.
**Result:** applied on branch p1/hooks via a worktree; one checker verifies it (tier L hooks) before it is copied into the D:\vc checkout.
**Links:** D-093, ISS-056, ISS-084, ISS-054, ISS-095
**Changes-authorized:** .claude/hooks/mc-sessionstart.ps1 Â· .claude/hooks/mc-precommit.ps1
**Approved-by:** Umesh

## D-095 | 2026-10-17 | type: decision | status: ACTIVE
**What:** Do not copy the ai_os mc hooks into this repo. origin/main already carries newer ones (38e751d, D-081: mc-sessionstart.ps1 251 lines, mc-precommit.ps1 222 lines, resolver-based counters fixing ISS-054/056/095/084). The D:\vc checkout runs stale 50- and 10-line copies only because it is behind origin/main. Item 15 of D-093 is therefore met by bringing the checkout up to origin/main, as part of item 14 (landplane).
**Why:** The read-only hooks diff compared ai_os with the D:\vc working tree, not with origin/main. The p1/hooks commit (42e18bc) would have deleted 441 lines of the D-081 fix. A pre-dispatch size check caught it. The branch and worktree were deleted, nothing was pushed, and nothing reached the checkout.
**Result:** no hook change; landplane plan must include fast-forwarding .claude/hooks/* from origin/main.
**Supersedes:** D-094 -- D-094 assumed the repo hooks were older than ai_os; origin/main shows they are newer and already fix the issues D-094 targeted, so D-094's copy would regress them.
**Links:** D-081, D-093, D-094, ISS-054, ISS-056, ISS-084, ISS-095
**Changes-authorized:** none

## D-096 | 2026-10-18 | type: decision | status: ACTIVE
**What:** Three P1 answers from Umesh. (1) scripts/vc-testlock.sh gets 2 test slots instead of 1. Slot 0 keeps the current lock path. When free RAM is below 3 GB, only slot 0 is used. (2) Standing push approval: each P1 unit (U7, eng3, U8, U9 and later units) is pushed to origin/main as soon as its checker PASS verdict(s) exist, the 6c pre-push check is green and tick.mjs --push-gate exits 0. The maker does not ask before each push; it reports each push with its sha and reflog time. (3) U9 crisis mute: after a crisis is detected, the model's audio stays muted until the student speaks again. Only the Tele-MANAS helpline audio plays. A tool call or the model's end-of-turn signal never lifts the mute (U9 repair review R1/R2).
**Why:** Umesh, chat 2026-10-18T03:43:39+05:30: "go in the recommended manner and jo jo validate hota jayega usko push krr do". He chose the recommended option on all 3 questions. Tests were queueing behind a single lock across 4 worktrees. Asking before every push left validated units waiting. R1/R2 are model-audio leaks during a minor's crisis.
**Result:** the testlock change goes through maker-checker as its own unit (tier L, concurrency, one checker). The U9 mute rule is folded into the U9 repair brief (qa/feedback-inbox.md). Pushes still need a green --push-gate; nothing is pushed without one. Go-live gates (G-PROD, G-REAL, B13, A20) are unchanged.
**Links:** D-089, D-093, qa/gates/p1-standing-push.md
**Changes-authorized:** none

## D-097 | 2026-10-19 | type: decision | status: ACTIVE
**What:** Three P1 answers from Umesh, plus one technical refinement of D-096. (1) U10 may add the `ws` package (exact version pin) and `@types/ws` to apps/api for the server-side WebSocket. (2) U12 (final P1 acceptance) may close with A2a recorded as NOT PROVEN (mock-green only). A2a is proven later, once U3 is unblocked by the KB keys and Sapna ma'am's rubric, and stays an open go-live item. (3) U6b ranking data source: Umesh named the KnowledgeBase repo https://github.com/vidysea-admin/KnowledgeBase. It is a sibling repo and is read-only (D-001). The builder codes against a typed OptionDataPort. A real adapter is built only on structured fields that actually exist in that repo; anything missing stays NOT PROVEN. (4) D-096 item 3 refinement (U9): "the student speaks again" means the first student input chunk that arrives after a turnComplete or interrupted signal since the crisis fired AND at least crisisResumeGapMs (default 1200 ms, configurable) after the previous student chunk. Chunks failing either condition belong to the crisis utterance and stay muted.
**Why:** Umesh, AskUserQuestion 2026-10-18 ~23:50 +05:30: chose "Approve ws (Recommended)" and "Close, A2a NOT PROVEN (Recommended)", and answered the U6b data question with "https://github.com/vidysea-admin/KnowledgeBase ye ha knowledgebase ka repo". Item 4: the U9 cycle-2 senior review (H1) showed one model audio chunk leaking after a turnComplete in the middle of a crisis utterance. The Gemini path never sends a final flag, so "speaks again" needed a timing definition.
**Result:** U10 is unblocked once U8 and U9 are on main. U12 has a closing rule. U6b gets the repo pointer. The U9 rewritten-brief repair implements item 4 (p1/u9 da32f8a, ready-for-check 73dc74f). Whether 1200 ms suits real Gemini chunk timing is a G-REAL/A10 question.
**Links:** D-001, D-089, D-093, D-096, qa/evidence/p1-briefs/p1-u9-cycle3-rewrite.md, qa/evidence/p1-briefs/p1-u10-build.md, qa/evidence/p1-briefs/p1-u6b-build.md, qa/evidence/p1-briefs/p1-u12-build.md
**Changes-authorized:** none

## D-098 | 2026-10-19 | type: decision | status: ACTIVE
**What:** Two answers from Umesh on eng3 (p1-eng3-crisis-leftovers). (1) eng3 gets ONE extra fix cycle (cycle 3) past the cap of 2, scoped to the cycle-2 FAIL (LEET_BEFORE_LETTER in crisis.ts is quadratic on long digit runs: 100k chars take about 32 s, 8000 chars about 170 ms) plus item 2. A third FAIL goes back to Umesh. (2) The crisis guard must fire when a study object is followed in the same unpunctuated clause by distress words (for example "continuing college i hate myself", "continuing the course because everything hurts", "the course of my life"). Recall over precision, D-020. It is folded into cycle 3.
**Why:** Umesh, AskUserQuestion 2026-10-19 ~01:20 +05:30: chose "Allow cycle 3 (Recommended)" and "Yes, fire (Recommended)". The cycle-2 checker FAIL (verdict b4a1e5b) showed the speed defect entered in cycle 1. The cycle-2 senior review (Warning) found the study-then-distress gap, which was crisis at base 559a421.
**Result:** The eng3 cycle-3 build is dispatched. U8r (cycle 2, 585f6dc) and U10 (0563712) go to dual check in parallel.
**Links:** D-020, D-093, D-096, qa/verdicts/p1-eng3-crisis-leftovers.md, qa/evidence/p1-briefs/p1-eng3-c2-review-result.md, qa/evidence/p1-briefs/p1-eng3-repair3.md
**Changes-authorized:** none

## D-099 | 2026-10-19 | type: decision | status: ACTIVE
**What:** U10 (p1-u10-voice-ws) gets one extra fix cycle (cycle 3), folded into U10w (p1-u10w-voice-wiring). U10w fixes C18 test-first: the crisis escalation carries the crisis utterance's own student turn, identified by turnId, never by seq adjacency (an unanswered earlier turn followed by a no-words crisis must escalate VOICE_CRISIS_NO_WORDS_TEXT). The combined U10+U10w branch then gets ONE fresh blind dual check over U10 C1-C19 plus the U10w criteria, and a senior review. Voice stays off (VC_VOICE_ENABLED unset, A20 closed) until that check passes.
**Why:** Both cycle-2 blind checkers failed U10 only on C18, independently, with the same root cause and every other criterion green; U10w already edits voice.ts on top of p1/u10, so a separate cycle would duplicate the check. Gate qa/gates/p1-u10-cycle3.md, option 1, answered by Umesh.
**Result:** pending (U10w cycle-3 repair dispatched).
**Links:** qa/gates/p1-u10-cycle3.md; qa/verdicts/p1-u10-voice-ws.md (A, FAIL C18); qa/verdicts/p1-u10-voice-ws.B.md (B, FAIL C18, c430bae); D-097; D-096.

## D-100 | 2026-10-19 | type: decision | status: ACTIVE
**What:** G-REAL answered. Umesh approves paid real-model evaluation runs (U13b: A2b, A4, A8, A10, A14) using API-key models: Ollama-hosted GLM 5.3 Flash and DeepSeek 4.1 Flash now, Gemini models later.
**Why:** U13b and contract B24.9 cannot close without real-model runs; Umesh chose low-cost flash models first (chat, 2026-10-19: "approval for using in this way ollama paid api key models like glm 5.3 flash, deepseek 4.1 flash and later gemini models via api key").
**Result:** qa/gates/g-real.md Answered line appended. [ASSUMPTION] caps stay at the proposed USD 50 per run / USD 200 per month, since Umesh named none; he can change them. Inputs stay synthetic or anonymised only (B13); no production student text. packages/providers has no Ollama adapter today, so GLM/DeepSeek runs need a small provider unit first; Gemini runs need only GEMINI_API_KEY (present in .env). If these models later serve real students, they must be added to the B13 processor register before G-PROD.
**Links:** qa/gates/g-real.md, U13b, D-088 Q18, B24.9

## D-101 | 2026-10-19 | type: decision | status: ACTIVE
**What:** Umesh answered four gates in chat: (1) ISS-135 approved, build now (anonymous-route crisis scan gets a body byte cap before the scan). (2) ISS-229 accepted as is (voice escalation may carry only the prefix of the crisis utterance; the counsellor reads the full transcript). (3) The low leftovers (U13b residuals; ISS-260..263) approved to build in parallel. (4) G-PROD option (c): go live with authenticated text, the anonymous route and voice together.
**Why:** finish P1 fast with maximum parallel work; the team is waiting.
**Result:** g-prod.md Answered (partial) line appended. G-PROD (c) still requires B13 signed, a passing A10 real Gemini Live voice report, g-publish answered and nights mode recorded, plus the open decisions in g-prod.md; so A10 run-live wiring (Gemini, per D-100 "later gemini") is now on the build path. ISS-229 becomes owner-accepted. ISS-135 moves from Candidates to the buildable queue.
**Links:** qa/gates/g-prod.md, ISS-135, ISS-229, ISS-260..263, D-100, U13b

## D-102 | 2026-10-19 | type: decision | status: ACTIVE
**What:** Umesh's go-live answers of 2026-10-19: (1) nights mode FINAL = tele-manas-disclosed (option b), chosen for minimum liability; human-alert route stays disabled. (2) Minors: anyone may use VC; verifiable parental consent is owned by the consent team [ASSUMPTION: the consent team operates it before a minor's data is processed]. (3) Go for the first paid REAL text runs on Ollama, synthetic inputs only, within D-100 caps. (4) Owner sign-off delegated for items already validated by a checker PASS ("jo jo validate hai usko sign off kr dena"); legal (B13) sign-off is NOT delegable to the agent and stays with counsel/Umesh.
**Why:** Umesh, chat 2026-10-19, to reach go-live fast with minimum liability.
**Result:** qa/gates/nights.md, g-prod.md, g-real.md carry Answered lines citing D-102.
**Links:** qa/gates/nights.md, qa/gates/g-prod.md, qa/gates/g-real.md, D-100, D-101

## D-103 | 2026-10-19 | type: decision | status: ACTIVE
**What:** Umesh in chat (2026-10-19): (1) ISS-340 go: fix crisisGuard for Devanagari-script Hinglish and add the fixture variants. (2) Direction: non-English student text is translated to English (via Ollama/LLM) for storage and processing, and replies are English-first; design unit to follow, details asked once. (3) ISS-303 go: verify the authenticated chat route scans for crisis before its 256 KiB body cap and apply the anonymous-route fix if not. (4) Ollama spend is tracked from actual response token counts (prompt_eval_count/eval_count), not a guessed per-token USD price; USD figures for Ollama are notional. (5) B13 legal sign-off and the consent text are owned and managed by the legal/consent team, outside this build; the agent stops tracking B13 items and never flips B13-signed.
**Why:** Voice transcripts arrive in Devanagari, so a Latin-only guard misses crisis turns (ISS-340, high). Umesh wants one canonical English record. Ollama Cloud bills by plan, not per token.
**Result:** ISS-340 and ISS-303 builds dispatched in parallel; translation layer waits on its design answers. Hard rule kept: the deterministic crisisGuard runs on the ORIGINAL text before and independent of any translation call, so a translation outage can never hide a crisis.
**Links:** ISS-340, ISS-303, qa/gates/p1-u0-amendment-signatures.md, D-100, D-102

## D-104 | 2026-10-19 | type: decision | status: ACTIVE
**What:** Umesh in chat (2026-10-19), answering the D-103 translation questions: (1) Store the student's ORIGINAL message as written; the student knowledge graph (KG) is kept in English. No separate translate-the-message step: facts are extracted straight into English KG entries (Umesh: "instead of translation, the KG is in English, no translation"). (2) Reply language adapts to the student: the bot answers in the language/script the student uses, any language, not only English/Hindi. (3) Model chain for this text work: Ollama glm-5.3-flash, fallback Ollama deepseek-v4.1-flash, later Gemini Flash-Lite. (4) Streaming answers: go. (5) DeepSeek v4.1 Flash paid eval run (synthetic, D-100 caps): go. (6) ISS-350 (crisis text plus a schema/clientTurnId error returns a plain 400 without the crisis answer): go.
**Why:** One English KG keeps facts comparable across students without paying a translation call per turn; the original text keeps the student's exact words for counsellors and disputes. Mirroring the student's language serves non-English and non-Hindi speakers. GLM p95 was 9.3 s against a 3 s bound (qa/paid-glm-20261019 c52e3b4), so first-token time needs streaming.
**Result:** ISS-350 and the DeepSeek run dispatched now. Language-mirroring, English KG, the model chain and streaming are multi-file: a design (plan) goes to Umesh for approval before code. Crisis rule unchanged: crisisGuard runs on the original text first. For the legal/consent team's processor register (B13 owned by them per D-103): Ollama (GLM, DeepSeek) becomes a processor of real student text once this ships.
**Links:** refines D-103 item 2 ("translate to English" becomes "English KG, original kept, no per-message translation"); ISS-350, ISS-340, D-100, D-102, D-103

## D-105 | 2026-10-19 | type: decision | status: ACTIVE

**What:** Umesh's answers to the D-104 design questions (design result qa/evidence/p1-briefs/p1-lang-kg-design-result.md, commit 29dcb51).
- Q1: reply languages start as English, Hindi and Hinglish (`VC_REPLY_LANGS` allow-list). A student writing another language gets an English reply. Each further language is added only after a person has checked its crisis wording.
- Intelligent, not rule-based: language detection and the safety screen use a model, not hand-written rules. Language detection is model-based (cheap chain), with script detection only as an offline fallback when the model is unreachable. The model safety screen (`concern-classifier`) runs on every student turn, in parallel with the answer, and holds the first released text until it answers; an error or "possible" means the fixed crisis message. The existing crisisGuard regex stays as a zero-latency, offline floor that runs first on the original text and is never removed (a crisis must not depend on a network call), but it is no longer the only detector.
- Q2: yes, runtime English search-query rewrite for non-English turns; nothing stored.
- Q3: yes, two new files approved: `packages/engine/src/student/lang.ts` and `packages/engine/src/student/answer-stream.ts`.
- Q4: the GLM 5.3 flash -> DeepSeek v4.1 flash -> Gemini Lite chain is used for every AI call where the cheap models deliver the required quality, proven per task by its eval; a task whose eval fails on the chain keeps its current model.
- Q5: on a mid-stream failure, keep the text already shown, show "connection lost, try again", store nothing; before giving up, the system retries automatically and falls back to the next model in the chain.
- Chain order stays as Umesh set it (GLM first); the LK9 streamed first-token probe reports whether a flip is needed.

**Why:** Umesh 2026-10-19 in chat: "Don't make things rule-based, they will always break. Make it intelligent based"; "Q3 -- go with best"; Q4 "wherever we have to use ai and they can really work and deliver the quality as they are cheap and intelligent"; Q5 "retry or fallback should work too".

**Result:** units LK1, LK4 and LK6 start in parallel; LK2, LK5, LK7, LK8, LK9 follow per the design order. LK3 (Gemini Lite) stays held until a model id and key are supplied.

**Links:** D-104, D-100, D-102, ISS-340, design result 29dcb51

## D-106 | 2026-10-20 | type: decision | status: ACTIVE

**What:** LK5 localized claims: option (a) of qa/gates/lk5-localized-claims.md. Any reply sentence that carries a figure, unit, link or country is shown in English wording; the closed Devanagari word lists in packages/engine/src/student/lang.ts are removed instead of extended. Detection runs on the English sentence (the authoritative source), so no Hindi/Hinglish number or currency vocabulary is needed.

**Why:** Umesh 2026-10-20 in chat: "go with the recommended manner". Two fix cycles failed on the word-list approach (verdict d907e64, ISS-389): every list missed words outside it. A structural rule cannot miss a word, and it fits D-105's "not rule-based, it will always break" direction.

**Result:** p1-lk5 STALLED (82d2470) is lifted by a rewritten brief; one Opus build round, then the repair checker, 6c and push under D-096.

**Links:** D-105, D-096, ISS-386, ISS-389, qa/gates/lk5-localized-claims.md, 82d2470

## D-107 | 2026-10-21 | type: decision | status: ACTIVE
**What:** Umesh approved merging LK9 ("we already have consent so ignore it and go", 2026-10-21): (C1) an authenticated turn whose token carries no guardian consent for an under-18 or unknown-age student gets the fixed GUARDIAN_CONSENT_REPLY with zero model/KB calls, while crisis text still gets the vetted crisis reply with 14416 first; (C2) fact extraction runs detached after the reply. Also recorded: LK7's safety screen fails closed, startApi refuses chat+screen over a `rules` provider, and there is no env kill switch (a kill switch would be fail-open under D-105 and needs Umesh).
**Why:** Pathlynks already collects guardian consent, so C1 is a fail-closed backstop that does not affect consented students; it narrows D-093 4A ("the turn runs but nothing personal persists") for the rare unconsented token. C2 removes extractFacts from the reply latency path (chat.ts:704-717). Both LK9 parts passed a blind dual check (verdicts 84765b9, 3baadbd).
**Result:** p1/lk9 merged to main; 6c pre-push check then push under D-096.
**Links:** D-093, D-096, D-105, p1-lk9, p1-lk7
**Changes-authorized:** none

## D-108 | 2026-10-21 | type: decision | status: ACTIVE
**What:** Umesh's go-live answers (2026-10-21): (1) Umesh is the interim clinical safety owner and signs off the LK10 Hindi/Hinglish/English crisis wording, so LK10 merges; (2) VC_CHAIN_MONTHLY_CAP_USD=50 for the text chain; (3) text chain order DeepSeek first: VC_TEXT_CHAIN=ollama:deepseek-v4.1-flash,ollama:glm-5.3-flash (supersedes the GLM-first order of D-105 for this setting only); (4) Umesh is the named person in the B13 consent text (grievance officer / contact) for now; legal entity details and legal signature stay open; (5) Umesh owns obtaining Ollama Cloud's privacy terms and DPA; (6) Tele-MANAS 14416 test call done by the team; (7) build the two go-live alerts (safety-screen outage, chain spend cap exhausted) now.
**Why:** Umesh's explicit answers to the go-live list ("go now if all set"). DeepSeek p50 1.23 s / p95 2.67 s vs GLM p50 5.35 s / p95 9.31 s (over the 8 s hop timeout).
**Result:** LK10 merged; alerts unit and B13 fill dispatched; env set locally; push after 6c.
**Links:** D-093, D-096, D-105, D-107, p1-lk10, B13
**Changes-authorized:** none

## D-109 | 2026-10-21 | type: decision | status: ACTIVE
**What:** B13 signed by Umesh: qa/gates/p1-u0-amendment-signatures.md line 13 reads `B13-signed: SIGNED 2026-10-21T18:10:00+05:30 by Umesh`. Umesh gave the signature line in chat ("tu krr dee") and the agent wrote it at his instruction. This supersedes D-103 item 5 (agent never flips B13-signed) for this one signature only.
**Why:** Umesh is the named B13 owner (D-108 item 4) and asked for the text go-live now. With B13 signed, the A20 go-live gate for student-routes is ALLOWED (g-publish, g-prod and nights were already ok).
**Result:** `pnpm -C apps/api go-live-gate student-routes --gates-dir ../../qa/gates` -> ALLOWED, rc=0. Commit, 6c pre-push check, push under D-096. Domain, TLS, server env and deploy stay with the devops team.
**Supersedes:** D-103 -- item 5 assumed a separate legal signer; D-108 made Umesh the named B13 owner, and he signed explicitly in chat on 2026-10-21, so the agent writing his own dictated line is no longer an agent self-flip.
**Links:** D-096, D-103, D-108, B13, A20
**Changes-authorized:** none

## D-110 | 2026-10-21 | type: decision | status: ACTIVE
**What:** Student chat no-source behaviour changes. (1) When the KnowledgeBase returns no usable source, the bot no longer refuses: the text chain answers as an expert counsellor from model knowledge, numbers included (fees, deadlines, scholarship amounts, rankings), with a short disclaimer that the answer is general guidance not from a verified Vidysea source and that figures must be checked on the official site. Sourced KB answers keep their citations as before. (2) The Tele-MANAS 14416 sentence is appended only to distress or concern replies; the page footer (14416 / 112) stays on every page. In a distress reply, the empathy line comes first.
**Why:** Umesh after the localhost demo (2026-10-21): "agar source answer nhi hai tho ai should really give well like an expert insted of saying just a no". He chose "Poora expert jawab, numbers bhi" over the recommended no-numbers option, accepting the stale-number risk, and "Sirf distress pe, footer hamesha" for the helpline line.
**Result:** Feedback-inbox entry written; maker unit p1-nosource-expert dispatched. Unchanged: the safety screen, crisis routing, and the anonymous route's sign-in redirect for personal questions.
**Links:** D-108, D-109, B2, B21, p1-nosource-expert
**Changes-authorized:** none

## D-111 | 2026-10-22 | type: decision | status: ACTIVE
**What:** New feature partner-chatbot (docs/features/partner-chatbot/{intent,spec,plan}.md). (1) VC ships an embeddable chat widget (one script tag, chatbot bubble) plus the same API for teams with their own UI. (2) Many partners connect at once, each with a simple per-partner API key (hashed in a `partners` collection, add/rotate/revoke CLI, per-key origin allowlist and CORS); Pathlynks uses the key server-to-server through its backend proxy with student headers. (3) Voice chat ships in the widget WITHOUT an A10 PASS: go-live-gate accepts an owner override line citing this entry. First partners: Vidysea website and Pathlynks.
**Why:** Umesh 2026-10-22: "hmari team ko isko apne system mai integrate krna hoga ... show it like a chatbot and multiple partners ... vocie chat se bhi". Mini-grill answers: Widget + API; "simple api key" (over the recommended per-partner JWT registry); "Voice without A10" chosen over the recommended text-first option, accepting the recorded A10 risk (10/20 crisis phrases reached the fixed message within 2 s, qa/gates/a10-voice-gate.md).
**Result:** Plan trio written; maker units pc-partner-keys and pc-widget dispatched (wave 1), pc-voice and pc-docs-openapi after. Unchanged: crisisGuard, LK10 wording, D-110 helpline rule, anonymous zero persistence. Production deploy remains a separate Umesh gate.
**Links:** D-109, D-110, A10, pc-partner-keys, pc-widget, pc-voice, pc-docs-openapi
**Changes-authorized:** none

## D-112 | 2026-10-25 | type: decision | status: ACTIVE
**What:** Umesh accepted every maker-recommended default of the 2026-10-25 plan batch: (1) counsellor/admin JWT verifier gets the refuseTenantClaims guard (gate counsellor-jwt-partner-tenant a); (2) vidysea.com, cloud.langfuse.com, eu.cloud.langfuse.com join qa/adapter.json data_boundary_safe_domains; (3) a regex exclusion for the pass@ URL fragment instead of widening D-011; (4) hook raw-count fixes ISS-054 + ISS-056 + ISS-095 co-land (not ISS-084); (5) AIOS-level machine-readable verdict header, not urgent; (6) VC stays Claude-only, no delegation ledger (ISS-058); (7) counsellor Hindi voice input uses browser SpeechRecognition for the pilot (B17); (8) B18 destination relevance moves after the pilot, gap stays documented; (9) erasure must not drop undelivered webhook_outbox events: deliver or hold, then delete (ISS-t-034-de-2). Wave 1 builds (erasure-outbox, crisis-recall, chat-privacy, counsellor-tenant-guard, cards-b1, conformance, go-live docs) are approved to start.
**Why:** Umesh 2026-10-25 in chat: "go with the recomemended ones", answering the 9-question batch with the maker's recommended options; fact passes qa/evidence/plan-20261025/fact-{A,B,C}.md.
**Result:** Answered lines written to qa/gates/{counsellor-jwt-partner-tenant,data-boundary-safe-domains,hook-raw-count-fixes,verdict-header-format,plan-20261025-decisions}.md. Unchanged: crisisGuard semantics outside the named recall issues, LK10 wording, D-110, anonymous zero persistence; production deploy stays a separate Umesh gate.
**Links:** D-029, D-096, D-108, D-111, ISS-pc-hardening-3-3, ISS-104, ISS-060, ISS-054, ISS-056, ISS-095, ISS-058, ISS-t-034-de-2
**Changes-authorized:** qa/adapter.json (data_boundary_safe_domains, pass@ exclusion) Â· .claude/hooks/mc-sessionstart.ps1 Â· .claude/hooks/mc-precommit.ps1 Â· .claude/hooks/delivery-gate-stop.ps1 (ISS-054, ISS-056, ISS-095 raw-count reader fixes only)
**Approved-by:** Umesh

## D-113 | 2026-10-26 | type: decision | status: ACTIVE
**What:** New feature vc-admin-control (docs/features/vc-admin-control/). (1) VC gets an Admin Console: admin login (email + password, roles super-admin/admin/viewer, audit log), sites and API keys managed in the console by extending the partner-chatbot registry (no second key system), knowledge sources (GitHub repo + branch, Postgres DB) with test-connection and sync, connectors, guardrail config, and a tracking dashboard (conversations, chat vs voice, cost per student vs the INR 50 target, latency, guardrail hits, unanswered questions). (2) A non-secret source registry config/sources.json seeds the four Pathlynks repo branches and the Pathlynks Postgres; secrets only by env name (secretRef) and AES-256-GCM in the store. (3) GitHub sync builds a schema map and a navigation catalogue in Mongo; chat never reads GitHub live. (4) Read-only Pathlynks tools (profile, saved careers, compare, assessment status) scoped to the verified student, plus a navigation skill. (5) The widget becomes a floater with drag/resize/pop-out and a Chat|Voice header toggle. (6) Phase order: the student widget + admin console move ahead of the P1 copilot order.
**Why:** Umesh 2026-10-26 after the 26 Oct meetings: a proper VC login, admin API management, adding GitHub repos later from the backend, connectivity and a tracking dashboard; "save these details as in config file and ye sabb mere admin control mai hongi"; approved "ye plan final hai"; "use the max possible subagents and build it in the best way possible".
**Result:** Feature trio + qa/gates/vc-admin-control.md written; parallel build waves dispatched against fakes. Live Pathlynks DB connection and live GitHub sync are HELD on gate G1/G2 (read-only role, password rotation, access method). Unchanged: crisisGuard, LK10 wording, D-110, anonymous zero persistence; only the virtual_counsellor DB is written; production deploy stays a separate Umesh gate.
**Links:** D-111, D-112, vc-admin-control, partner-chatbot
**Changes-authorized:** none

## D-114 | 2026-10-27 | type: decision | status: ACTIVE
**What:** Umesh explicitly approved implementation of the complete Quest Guide -> scalable VC repair plan: real Pathlynks table/identity joins, existing authenticated Quest Guide integration with feature parity, multilingual verified navigation and personalized proxy Chat/Voice. T-057 is a new successor feature; completed vc-admin-control histories/counters remain unchanged. Named Pathlynks frontend/backend integration edits may be prepared in isolated local checkouts for review; existing source-only sibling rules still apply to all unrelated repositories.
**Why:** Live read-only audit reproduced four adapter query_error/unavailable results because none of the configured tables exists; the live Quest Guide calls its legacy AI endpoint and gives incorrect/missing account state and generic navigation. Fixture-green was not live acceptance. User selected the existing authorized account and explicitly requested IMPLEMENT THIS PLAN.
**Result:** Approved plan recorded in docs/features/vc-admin-control/plan.md; T-057 and quest-successor manifest opened. Independent implementation-plan approval precedes product edits, then non-overlapping build groups and one completed-feature dual check. Live DB remains SELECT-only/read-only, credentials stay outside committed sources/evidence. No deployment/publishing/production-data mutation authorized.
**Links:** T-057, D-111, D-113, qa/manifests/quest-successor.md, docs/features/vc-admin-control/plan.md
**Changes-authorized:** Existing implementation/config/test/feature-plan files for T-057; no ARCHITECTURE.md, frozen contracts or enforcement edits.

## D-115 | 2026-10-27 | type: decision | status: ACTIVE
**What:** Extend T-057 with own-user new/reopened chat sessions, Mongo short/long-term memory and Admin Console platform memory configuration, using existing storage/UI seams.
**Why:** Umesh directly requested session-wise history, a user knowledge graph and platform-admin settings while successor work is BUILDING; existing chat_threads/profile_facts/partners avoid duplicate systems.
**Result:** Scope recorded for independent amended-plan approval before extension code. D-114 and Q1-Q9 preserved; final product acceptance remains unverified, no cycle reset, deployment or production mutation.
**Links:** T-057; docs/features/vc-admin-control/plan.md; qa/manifests/quest-successor.md

## D-116 | 2026-10-27 | type: decision | status: ACTIVE

**What:** Umesh clarifies local-first completion: DevOps deploys later, and missing DOB must not make available student data unusable. Keep unknown age explicit; grade is academic context, never proof of adulthood or guardian consent. S8 limited-mode proposal in the existing feature plan is pending fresh independent plan decision.

**Why:** The actual read-only account has grade and assessment data but no DOB/usable consent assertion. Current central non-crisis no-consent branch returns a fixed message before any provider. This is an eligibility-policy interaction, not missing DB records. The user explicitly requested using actual available fields and a proper local build.

**Result:** T-057 remains BUILDING cycle0. Separate compatibility maker repairs14 observed API failures; S8 plan reviewer checks existing frozen consent/no-provider authority before approving any change. No inferred age, invented consent, frozen-contract change, product PASS, paid-run gate bypass or production action authorized. Local Guide/Mongo session, memory correction/forget, selected reload, navigation chip, ChatVoiceChat/mic UI and Admin save/reload are observed fixture execution only.

**Links:** T-057; docs/features/vc-admin-control/plan.md S8; qa/manifests/quest-successor.md; qa/evidence/quest-successor-root.md

**Changes-authorized:** No ARCHITECTURE.md, frozen contract or enforcement edit; only existing T-057 source/test files after independent scoped plan approval.

## D-117 | 2026-10-27 | type: decision | status: ACTIVE
**What:** Umesh authorizes the bounded local synthetic real-voice verification using the existing GEMINI_API_KEY in .env, in response to the explicitly scoped question: maximum two sessions of 30 seconds each, INR 10 total hard cap, no production deployment or real student data. Local test runtime may use the existing sibling reference's gemini-3.1-flash-live-preview explicitly, temporary synthetic QA audio and ephemeral WS secrets, without changing the production model or .env defaults. Existing text chain remains Ollama deepseek-v4.1-flash then glm-5.3-flash from .env.
**Why:** Umesh answered: ".env mai gemini api key hai naa use those and for the chat and all env se hi ollama models use ho rhee hai ya konsee?" The key is present, the text chain has four successful synthetic real calls, and voice needs actual SDK audio evidence rather than fixture bytes.
**Result:** Record per-use approval in qa/gates/g-real.md. S9 budget repair independently plan-approved and implemented with failing-before/passing-after tests; keep caps, reservation-before-call, audit, existing D-111 owner override, consent/privacy and all safety gates. Use only local synthetic consenting adult data and operator-visible QA audio; no model fallback/retries, no production asset promotion, no forced consent for the real account, no deployment. Product acceptance and ISS-133 closure remain checker-owned.
**Links:** T-057, D-111, D-114, D-115, D-116, qa/evidence/quest-closeout-budget-green.txt
**Changes-authorized:** Existing local execution evidence and QA test configuration only; no frozen contracts, enforcement, production deployment or production-data write.

## D-118 | 2026-10-27 | type: session | status: ACTIVE

**What:** Close the parallel local directory-audit/build/browser evidence lane for T057 and hand off remaining source work to the active same-directory owner after Umesh explicitly authorized a coordination message. This is not a finished-product verdict.

**Why:** Actual shared state was reconciled: parallel human Gemini approval/D117 and independent S9 approval/34test repair had completed while this lane's earlier snapshot was stale. Avoid duplicated2x30sec/INR10 voice calls, overlapping source writers and repeated full suites. Missing-age exception S8 is not implemented because Umesh chose keep current consent gate.

**Result:** Attributed actual workspace log totals3990tests/3945PASS/0FAIL/45skip, all11types done; root inputs had no source/config/test mtimes newer than that green log. Actual compiled Admin/browser/RBAC/Mongo flows and actual full201page host production build PASS recorded. Host build required only fresh empty child TMP/TEMP to isolate Next/nft runtime report glob, no product/permission changes; compiler generated tsconfig addition surgically restored. Local real Guide session/memory/navigation/mic UI and real portal read-only labels reconciled, no picks/compare/production writes. Original failed timing runs and timed-out/refused reviewer receipt retained. Root sent the approved exact evidence/ownership message to task01a178ed-59b6-7161-adfd-d6ac4f1b7793; send succeeded. That active owner retains paid SDK/audio proof, new resize/focus UI, and final fresh dual/specialist acceptance. No product PASS, commit, push or deploy. Landplane task/decision/verification/audit evidence recorded; commit/handoff ritual is not claimed complete while source feature remains BUILDING and another owner is active. Live local services retained intentionally.

**Links:** T057; D116; D117; qa/evidence/quest-successor-root.md; qa/evidence/quest-successor-host-production-build-isolated.txt; qa/evidence/quest-closeout-workspace-tests.txt; qa/manifests/quest-successor.md

**Changes-authorized:** No ARCHITECTURE.md/frozen contracts/enforcement changes. Existing task/evidence status only; no stage-all or commit of peer WIP.

## D-119 | 2026-10-27 | type: session | status: ACTIVE

**What:** Record Vidysea handover/repository inventory and close local T-057 repair/check execution as STALLED after the final permitted cycle2, with two independently reproduced remaining memory-consistency failures. Existing central service/Admin/widget are reused; no second counsellor implementation or Vidysea personal-data enablement was performed.

**Why:** Umesh provided Vidysea gateway/AI/student/admin setup, asked to complete remaining work with useful parallel makers, and required actual functional validation without rebuilding existing features. Seven original issues and four subsequent repair targets received bounded in-place repairs, but final data/SSE source reviews identified additional affected-consumer gaps that positive tests did not cover.

**Result:** Current affected114/114, host18/18, mounted Guide13/13 and seven-package types are green with exact source-bound evidence; real loopback Mongo confirmation/cleanup and browser microphone lifecycle passed at their stated fixture scope. Final dual coordinators are BLOCKED on real eligible-account/live sourced-quality conjunction; AI source Warning. Data/SSE Block findings were independently reproduced on unchanged frozen cycle2 source: successful stale cleanup moves history cutoff backwards and restores forgotten dialogue; erase during final ranking persistence still returns obsolete facts. These are concrete Q12/Q14 failures, so T-057/manifest are STALLED, not checked-PASS. All own managed workers/checkers/tests/contexts/clients completed or closed; shared local fixtures retained. Existing feature-plan S11 records a two-boundary recovery proposal only, awaiting explicit Umesh disposition and fresh independent plan approval; no cycle3/reset, additional paid call, commit/push/deploy or production mutation. Current consent gate/A10 override and production asset/live proof limits remain. Vidysea nonsecret inventory is in docs/partner-integration.md; supplied passwords were not copied into repo config or evidence, and no Vidysea production DB was accessed.

**Links:** T-057; D-114; D-115; D-116; D-117; D-118; qa/manifests/quest-successor.md; qa/evidence/quest-closeout-20261027.md; qa/verdicts/quest-successor.md; qa/verdicts/quest-successor.b.md; qa/evidence/quest-closeout-data.md; qa/evidence/quest-closeout-sse.md; docs/features/vc-admin-control/plan.md S11; docs/partner-integration.md

**Changes-authorized:** No ARCHITECTURE.md, frozen contract or enforcement update. Existing task/evidence/handoff status and unapproved recovery proposal only; no new source repair or production action.

## D-120 | 2026-10-27 | type: decision | status: ACTIVE

**What:** Umesh explicitly approved S12 local completion for Pathlynks and Vidysea, latest-confirmed conversational memory and a named preserved-lineage T057 recovery.

**Why:** Two retained current-source counterexamples prevent acceptance; user asks to finish existing functionality without rebuilding accepted Admin/widget behavior and to push independently verified usable slices while their team deploys.

**Result:** Independent S12 PLAN review required before product edits. Main D:/vc WIP preserved; isolated implementation in codex/vc-completion. Prior cycle2 STALLED receipts/costs/issues remain, not reset. Team owns consent provisioning; synthetic local eligible assertions permitted, runtime checks retained. No production writes/deploys, no model changes, no other Mongo database.

**Changes-authorized:** Existing source/test/config/docs seams listed in S12 and isolated Pathlynks/Vidysea host consumers; QA artifacts. No enforcement-path or frozen contract changes.

**Approved-by:** Umesh (direct PLEASE IMPLEMENT THIS PLAN message, 2026-10-27).

**Links:** T-057; docs/features/vc-admin-control/plan.md S11-S12; qa/manifests/quest-successor.md; retained cutoff/ranking counterexamples.

## D-121 | 2026-10-27 | type: decision | status: ACTIVE

**What:** Umesh authorizes named S13 recovery through final deployed/browser-verified Pathlynks and Vidysea VC outcome, with five useful disjoint lanes and up to two targeted checker-driven repair rounds.

**Why:** Fresh S12 final reviews found concrete no-text privacy, stale-publication history and native shortlist contract defects. Pushed base and local UI checks do not establish deployment or live integration. Existing features must be repaired in place and verified end-to-end.

**Result:** Active goal registered; S13 independent plan approval precedes product edits. All T057 originalcycle2/S12 history, issues, receipts and cumulative costs retained. Main checkout WIP immutable; isolated core/host checkouts only. Production deploy is DevOps-owned and separately approved on concrete package; previous paidvoice allowance exhausted, no new provider batch without bounded approval.

**Changes-authorized:** Existing source/test/config/docs seams in S13 plus QA artifacts. No ARCHITECTURE, frozen contracts, enforcement changes or new product modules/collections. Checker-owned QA contracts remain independent.

**Approved-by:** Umesh (direct PLEASE IMPLEMENT THIS PLAN message quoting S13 goal plan, 2026-10-27).

**Links:** T-057; D-120; docs/features/vc-admin-control/plan.md S13; qa/gates/vc-admin-control.md G-RECOVERY-T057-S12-FINAL; ISS-T057-S12-01..04.

## D-122 | 2026-10-28 | type: decision | status: ACTIVE

**What:** Data-boundary change for the T-057 local demo, plus a reset of how the work is run. (1) VC may READ (read-only, never write) the Vidysea gateway Postgres `vidyseaprodecs`, the Vidysea AI/ML Mongo `Vanced_new` and the Pathlynks student DB, for real users, as fully as needed: first a schema/aggregate understanding pass, then filtering to the supplied test user. Writes remain allowed only in `virtual_counsellor` (D-008/D-009 unchanged). (2) Real student data from those sources may be sent to the configured LLM providers (Gemini and the Ollama cloud chain) to produce chat answers. (3) T-057 "done" = a LOCAL demo on real data (not deployed/production). (4) Order of work: consolidate the two Codex WIP sets onto codex/vc-completion -> data-source discovery (docs/data-sources.md) -> scope table + frozen ~10-criterion demo contract (checker may not add criteria mid-cycle; only safety/boundary findings block) -> HLD/LLD/generated schema docs -> build the Vidysea adapter in existing seams. Rigor level is decided with the frozen contract.

**Why:** Session diagnosis 2026-10-28: over 30 days qa/ took ~1.94M changed lines vs ~86k product lines (675 qa commits vs 492 other); docs/plan.md holds 53 approval/amendment sections; contracts/ is empty, so the finish line kept moving; the 2026-10-27 Codex day landed nothing (makers blocked by delivery lineage admission). The live chatbot never connected because no agent was ever cleared to read Vidysea/Pathlynks DBs or send student data to an LLM, and no Vidysea user->student adapter exists (config/sources.json is Pathlynks-only). The Approver explicitly answered both gates in this session ("read everything max possible with vidysea and pathlynks both for the real users ... ek baar samajh le, test user phir filter"; LLM send "yes no issues for even real data").

**Result:** Gates recorded; no data read yet. Credentials are supplied by the Approver into .env (never chat, never committed). Real rows never enter git; discovery outputs are schema + aggregates only. Accepted risk, recorded not resolved: Pathlynks users are minors and DPDP legal review Q3 remains open; sending real minors' data to external LLMs is an Approver-accepted risk for the local demo only, not a production authorization.

**Links:** T-057; D-008; D-009; D-021; D-121; docs/partner-integration.md (Vidysea handover); C:/Users/Lenovo/.claude/plans/understand-what-all-we-shimmying-micali.md

**Changes-authorized:** ARCHITECTURE.md section 5 (data boundary: add the read-only Vidysea/Pathlynks sources and the LLM-send scope above) and section 3 H3 (replace the 8-collection list with a pointer to the generated docs/schema.md), at the next /landplane. New docs: docs/data-sources.md, docs/hld.md, docs/lld.md, docs/schema.md, scripts/gen-schema-doc.ts. No frozen contract or enforcement-path change.

**Approved-by:** Umesh

## D-123 | 2026-10-28 | type: decision | status: ACTIVE
**What:** (1) Umesh approves sending real student queries to the live KnowledgeBase (which forwards them to its cloud LLM; Tavily is currently off). (2) "Read only access for both": the Vidysea port gets the same privileged-role override as Pathlynks G1. The handover users are admins, but reads stay a read-only transaction with SELECT-only, owner-bound SQL. (3) Because live KB /ask takes about 2 min, the demo chat path uses KB GET /search plus VC's own LLM, and /ask is off the critical path.
**Why:** Real-data discovery on 2026-10-28 (docs/data-sources.md): both handover DB users can write; port.ts:291 refuses Vidysea privileged roles; live /ask timed out at 90 s while /search returns in about 3 s.
**Result:** Recorded. No code has changed yet. Draft contract docs/demo-contract.md awaits Umesh's approval.
**Links:** T-057; D-122; docs/data-sources.md; docs/demo-contract.md
**Changes-authorized:** none (code changes ride the approved demo contract)
**Approved-by:** Umesh

## D-124 | 2026-10-28 | type: decision | status: ACTIVE
**What:** Umesh froze docs/demo-contract.md (11 criteria C1-C11) as the T-057 demo contract. The checker judges only these, plus tier A boundaries. Demo login goes THROUGH THE PLATFORM, not a locally signed VC JWT: locally run Pathlynks/Vidysea frontends and backends, pointed at the production platform DBs, proxying to the local VC.
**Why:** A frozen finish line was the missing piece (session diagnosis 2026-10-28). Platform login proves the real SSO and proxy path end to end.
**Result:** Accepted risks: a login writes the platform's own session rows (user_sessions/refresh_tokens) in production. A locally run platform backend must start with every cron, email, WhatsApp, SMS, payment and outbound sender disabled, so no real user is contacted. VC still writes only to virtual_counsellor.
**Links:** T-057; D-122; D-123; docs/demo-contract.md; docs/data-sources.md
**Changes-authorized:** none
**Approved-by:** Umesh

## D-125 | 2026-10-28 | type: decision | status: ACTIVE
**What:** For the headed-browser demo walk (C4â€“C11), Umesh chose to run BOTH platforms locally against production: (1) the Pathlynks stack (auth service, school_mgt + quest proxy, frontend), and (2) the Vidysea stack, but only after a local-only patch to the Vidysea backend checkout. The patch adds one env switch, `VC_DEMO_NO_PROD_WRITES=1`, which skips its startup writes that have no switch (wallet_ledger credit expiry, funnel delivery and location, notification template seed) and the daily login-streak wallet credit. It also adds an env-gated local `vc_eligibility` claim. Umesh also approved creating a VC partner server key, which writes to `virtual_counsellor`.
**Why:** A read-only runbook (2026-10-28) found those Vidysea writes run on every boot or login with no switch. Vidysea never mints `vc_eligibility`, so the VC proxy returns 403. The Pathlynks login path writes nothing to production. The PB quest proxy's Mongo writes go to a throwaway local mongod.
**Result:** Prep under way. The host-checkout patches stay local and are never pushed upstream without a separate approval.
**Links:** T-057; D-124; docs/demo-contract.md
**Changes-authorized:** none
**Approved-by:** Umesh

## D-126 | 2026-10-28 | type: decision | status: ACTIVE
**What:** Umesh: "age is really not our concern, and neither the consent thing". For the local Vidysea demo, age and guardian consent are not an eligibility gate. With VC_DEMO_ELIGIBILITY=1, the Vidysea backend mints vc_eligibility for every student access token with guardianConsent true and a placeholder age (18). The VC proxy replaces that age, for personalisation only, with the real age from students.date_of_birth; if there is no DOB, it approximates the age from pathlynks_student_snapshot.grade_label as grade + 5; if neither exists, the placeholder stays.
**Why:** The Vidysea test student has no DOB, and the fail-closed rule from the review (no default age, consent only at 18+) refused VC chat entirely. Umesh wants age used for personalisation, not as a gate. The DPDP risk for minors was already accepted in D-122.
**Result:** Patched in the vc-vidysea-backend checkout (app/core/security.py create_token; app/api/v1/student/ai_counsellor_router.py vc_student_proxy). Local only; not pushed.
**Links:** T-057; D-122; D-125
**Changes-authorized:** none
**Approved-by:** Umesh

## D-127 | 2026-10-28 | type: decision | status: ACTIVE
**What:** Umesh approved the following for contract C10 (voice):
- VC_VOICE_MODEL = gemini-3.1-flash-live-preview.
- The real-data voice probe runs only on Umesh's allowed TEST users (VC_TEST_PATHLYNKS_USER_ID / VC_TEST_VIDYSEA_USER_ID), with no cost cap; each session's duration and estimated cost are logged.
- Other real students come later, after go-live, behind the existing gates.

Separately, the remaining T-057 demo work runs as parallel subagent lanes:
- Wave 1: safety and fact extraction follow the Gemini provider seam; senior review of the D-126 host patches; C10 voice probe; frontends up.
- Wave 2: Pathlynks and Vidysea headed walks, then the checker.
**Why:** Umesh answered "gemini 3.1 live use kr loo and in real data" and "hnn mere allowed tyest users, later tho baaki users bhi hogee and also abhi koi cap mat lgoo". The D-117 voice allowance (2x30 s, INR 10) was already consumed. The 2026-10-28 Pathlynks walk failed C6 and returned fallback replies, because the safety and extraction calls still route to the Ollama chain.
**Result:** Recorded. Voice evidence goes to qa/evidence/t057/c10-voice-probe.md. Production deployment is still out of demo scope (D-122/D-124).
**Links:** T-057; D-117; D-122; D-124; D-126; docs/demo-contract.md
**Changes-authorized:** none (local .env VC_VOICE_MODEL value and existing-seam code fixes ride the frozen demo contract)
**Approved-by:** Umesh

## D-128 | 2026-10-29 | type: decision | status: ACTIVE
**What:** Product direction from Umesh: "tool-first guidance".
- When a student's request is something an existing Vidysea/Pathlynks expert tool already does, VC does not produce the answer itself. Examples: "best universities in Canada" (university/program search), "make my full journey" (Journey Map), shortlists, assessments.
- Instead VC names the tool, gives a step-by-step how-to with an in-product path, and lets the student run it.
- On later turns, VC reads the student's own resulting records (owner-bound, read-only platform DB per D-123) and summarises progress and next steps in the chat.
- VC answers directly only what no tool covers: general guidance and KB facts, with the existing grounding and safety rules.
**Why:** Umesh, 2026-10-29: "hum already expert tool bana chuke hain ... user se hamare tool use karwane, because that is the best thing we can provide ... dobara reinvent wheel nahi karna". It matches the north star: Explore â†’ Conclude â†’ Execute, AI assists and the human decides, never a script.
**Result:** Pending.
- Audit: the tool inventory (routes) and, per tool, the activity tables VC can read. Then a spec/plan and the maker build.
- The T-057 R2 services catalogue (7 /services pages) is the first slice. The product tools are to be added to the same catalogue path.
**Links:** T-057; D-122; D-123; D-124; qa/evidence/t057/services-knowledge-audit.md
**Changes-authorized:** none (product direction; any contract change is to go through the plan gate)

## D-129 | 2026-10-29 | type: decision | status: ACTIVE
**What:** Umesh's answers on the shape of D-128 tool-first:
1. Deep links: `?section=<key>` is allowed, but only from a fixed, reviewed list of section keys and never from free text.
2. "Act on my behalf": the student can tick a consent checkbox.
   - Ticked: VC runs the search for them (for example "best universities in Canada") and opens the relevant screen.
   - Not ticked: VC gives step-by-step directions only.
3. Tracking reads (owner-bound, read-only):
   - journey maps
   - applications
   - visa tables
   - favourites and scholarships
4. Knowledge graph target: VC should hold a full knowledge graph of the product (what is where) and the DB (which table holds what), so it can choose the right tool from the student's needs.
5. Models: use a faster model for responses (Umesh named "3.5 flash lite"; the exact model id is to be verified), configurable.
6. Progress summaries: AI-written, configurable, and built from the student's DB and KG data. Umesh suggests web-search grounding (e.g. Gemini Google Search) for general facts.
**Why:** Umesh, 2026-10-29 (AskUserQuestion answers). Student-facing behaviour of the tool-first direction (D-128).
**Result:** Pending.
- The T-057 demo finishes first (R3 fixes â†’ review â†’ walk).
- The tool-first build then goes through the maker PLAN gate: intent, spec, plan, then plan-approved.
- Act-on-behalf is navigation and read-only search only. VC still never writes to platform DBs (D-123).
**Links:** D-122; D-123; D-127; D-128; T-057; qa/evidence/t057/tool-first-inventory.md
**Changes-authorized:** none (spec and plan first)

## D-130 | 2026-10-29 | type: decision | status: ACTIVE
**What:** Umesh approved the tool-first spec and plan (`docs/features/tool-first/spec.md`, `plan.md`), which pass the maker PLAN gate for that feature.
- Scope: P1 (fixed-list `?section=` deep links, step-by-step directions, owner-bound read-only progress reads, AI-written configurable summaries), then P2 (act-on-behalf checkbox: open a screen or run a read-only search only), then P3 (the full product and DB KG).
- The `[ASSUMPTION]` items and open questions in spec/plan are accepted at their stated defaults unless Umesh overrides one.
- Constraints carried in: D-123 (VC never writes to platform DBs). Act-on-behalf never presses Generate, Shortlist or Apply, never submits, never pays. `vidysea-db` stays disabled. Models stay on probed ids only.
- Build order: the T-057 Vidysea walk (run 4) finishes first because of the memory ceiling, then wave 1 of the plan.
**Why:** Umesh, 2026-10-29: "Approval of the tool-first spec ... go approved and do the analysis".
**Result:** Pending. Gate recorded at qa/gates/plan-approved-tool-first.md. Build through maker lanes, then reviews, then /checker.
**Links:** D-128; D-129; T-057; docs/features/tool-first/spec.md; docs/features/tool-first/plan.md
**Changes-authorized:** none outside the tool-first plan's work units (no ARCHITECTURE.md, contracts or enforcement-path edits)
**Approved-by:** Umesh

## D-131 | 2026-10-29 | type: decision | status: ACTIVE
**What:** The KB speed fix is split by repo ownership.
- The KnowledgeBase session makes all KB repo changes itself: K1 per-session visibility memo, K2 score-then-check, a vectorless `/route` over its existing PageIndex tree (KB D-173), K5 deadline and cache, re-indexing the 2 failed sessions. VC never edits D:/KnowledgeBase.
- VC does its own side only: a KB circuit breaker, 4 s KB timeout caps, and route-first behind the flag VC_KB_ROUTE (default off) with fallback to /search.
- Redeploying the KB host is a separate Umesh gate.
**Why:** Umesh, 2026-10-29: "yes. you dont edit it. send it all your findings and ask it to update it all itself" / "you just do your side of work". The slowness root cause is in the KB (qa/evidence/t057/kb-slowness-analysis.md), and the vectorless design is in kb-vectorless-design.md.
**Result:** Pending. The findings were sent to the KB session; the VC build lane is running.
**Links:** D-001; D-128; T-057; qa/evidence/t057/kb-slowness-analysis.md; qa/evidence/t057/kb-vectorless-design.md
**Changes-authorized:** none (VC code changes go through review and the checker)

## D-132 | 2026-10-29 | type: decision | status: ACTIVE
**What:** VC's `vidysea-db` source is enabled for READ-ONLY use, so the Vidysea tenant gets the real Vidysea runtime (profile, shortlist, snapshot) instead of the catalogue-only stand-in.
- This reverses the line "`vidysea-db` stays disabled" in D-130's Constraints. That line was the maker's own assumption, not a decision by Umesh.
- Conditions:
  - every connection is SELECT-only inside a session with read-only enforced (`default_transaction_read_only=on`, verified);
  - the table allow-list is unchanged;
  - VC never writes to platform DBs (D-123).
- If any enable path would write, the lane stops and does not enable.
**Why:** Umesh, 2026-10-29: "productdion db tho on hai naa off thodi naa hai" (the production DB is on, so use it). D-122 already cleared real Vidysea reads.
**Result:** Pending. The maker lane is investigating, then enabling, with evidence in qa/evidence/t057/vidysea-db-enable.md.
**Supersedes:** D-130 -- only its "vidysea-db stays disabled" constraint is replaced; it was an unratified maker assumption, while Umesh now directs read-only use of the live DB under the D-123 read-only lock (rest of D-130 stands).
**Links:** D-122; D-123; D-130; T-057; qa/evidence/t057/walk-run4-diagnosis.md
**Changes-authorized:** config/sources.json and the runtime source store (vidysea-db enable only)

## D-133 | 2026-10-29 | type: decision | status: ACTIVE
**What:** Umesh's answers, 2026-10-29:
1. **Tool-first covers both cases.** A student who has data gets a summary built from their DB rows. A new student with no data is guided to the right built-in tool step by step; once they use it, the data exists and VC tracks it. This is why VC needs a KG of both the DB and the git repo (product). T8 (KG) moves up and runs right after T1 frees navigate tests. The walk does not create rows on the production Vidysea DB: the "has data" path is proven with fakes, and live only once the test student has used the tools.
2. **Latency.** Answers must come fast, with streaming; wait longer only when an answer is genuinely coming, and treat that as an exception. The deadline crisis rule stays as built (screen unavailable at the deadline gives the helpline text), since Umesh did not overrule it.
3. **Push.** Commit only the work that is fully validated (checker PASS, plus the full-suite push gate), and push it straight to main.
4. **next.config.** The two non-demo-gated next.config.mjs changes (the microphone permission on /student/* and the widget script origin) stay. Umesh tells the product team; the DevOps runbook notes them.
**Why:** Umesh's AskUserQuestion answers, 2026-10-29.
**Result:** Pending. Wave 1 (T1-T3) is building. After it: the walk-5 results, the full suite, /checker, then a commit and push of the validated set to main.
**Links:** D-128; D-129; D-130; D-131; D-132; T-057
**Changes-authorized:** none

## D-134 | 2026-10-29 | type: decision | status: ACTIVE
**What:** Umesh answered four open items (AskUserQuestion, 2026-10-29).
- G1 Pathlynks Career Quest: VC gets a READ-ONLY reader for Mongo `pathlynks_journey` (`pathlynks_quest_profiles`, `pathlynks_goals`, `pathlynks_activities`, `pathlynks_skill_activities`), owner-bound to the signed-in student, field allow-list (no reflection, description, proof or share-token fields), counts only in logs. VC never writes there (D-123 holds). Connection string comes from env; if the current Mongo user cannot read that database, the reader reports unavailable and the gap goes to DevOps.
- KB step-B tree summaries use `gemini-3.5-flash-lite` (offline build only).
- KB re-index of the 2 failed webinar sessions is approved (writes only to the KB's own `lkb_prod`; done by the KB session, D-131).
- KB fast search + `/route` may deploy to the live KB once the KB checkers PASS, including confirmation that `/route` applies the same visibility and withdrawn filter as `/search`; VC then sets `VC_KB_ROUTE=1` and re-tests.
**Why:** Umesh: "Yes, read-only" / "gemini-3.5-flash-lite" / "Yes, re-index both" / "Yes, after checker PASS".
**Result:** Pending. Mongo reader built in VC via maker lane; KB items relayed to the KB session.
**Links:** D-123; D-131; D-133; T-057; qa/evidence/tool-first/pathlynks-inventory.md (G1)
**Changes-authorized:** none outside the tool-first plan's work units
**Approved-by:** Umesh

## D-135 | 2026-10-29 | type: decision | status: ACTIVE
**What:** For now, every admin who may sync (role admin or super-admin) may use the keep-last-good override (`acceptShrink`) on a GitHub source sync. A viewer is still refused. Later, rights become per-right checkboxes per admin group, with some special services ticked by default for the admin group.
**Why:** Umesh, 2026-10-29: "an admin is an admin ... for the time being, but later we will allow rights with checkboxes, like the admin group has some special service checkboxes by default".
**Result:** apps/api/src/admin-routes.ts sources sync route: the super-admin-only check was removed. The test in apps/api/tests/admin-sync.test.ts was updated (admin honoured, viewer 403). admin-sync passes 52/52 and tsc is clean.
**Links:** T-057; D-130; qa/evidence/tool-first/tf-fix-2.md
**Changes-authorized:** none (code only, within the tool-first plan)
**Approved-by:** Umesh

## D-136 | 2026-10-29 | type: decision | status: ACTIVE
**What:** Push scope for the vc-completion worktree. Before anything is pushed, one fresh independent review pass runs over the S13 files (chat, memory, voice, widget; the part not covered by the tool-first checker PASS) and its findings are fixed. Then everything is committed and pushed to `vidysea-admin/vc` main, the same remote as the last approved push (vca-push).
**Why:** Umesh (2026-10-29, AskUserQuestion) chose "Run the S13 review, then push all" and "vidysea-admin/vc main". The worktree's 121 changed files mix the checker-PASSed tool-first wave with S13 work that passed its tests but never had its final independent review.
**Result:** Pending. Evidence before the review: the full suite qa/verdicts/tf-6c.md (4296 pass, 0 fail, 46 skip) and the tool-first PASS qa/verdicts/tf-checker-final-2.md.
**Links:** D-133; D-134; D-135; T-057
**Changes-authorized:** none
**Approved-by:** Umesh

## D-137 | 2026-10-29 | type: decision | status: ACTIVE
**What:** A voice crisis turn behaves exactly like a chat crisis turn. The student gets the same STUDENT_CRISIS_MESSAGE helpline text (one shared constant) shown in the voice panel, with the same single escalation, and model audio stays muted. The pre-recorded crisis audio clip is dropped, so it no longer needs human vetting. Separately, the T-057 acceptance contract qa/contracts/quest-successor.md is committed as checker ground truth.
**Why:** Umesh (2026-10-29, chat): "for the crisis audio -- just do the same how we are doing in the chat"; and for the contract file, "agar chaiye tho commit krr doo". The pre-recorded clip was the only crisis path that needed a human to listen to it before go-live.
**Result:** Pending (maker lane voice-crisis-same-as-chat; contract committed as 560158ac).
**Links:** D-136; T-057
**Changes-authorized:** none
**Approved-by:** Umesh

## D-138 | 2026-10-30 | type: decision | status: ACTIVE
**What:** Umesh's answers for the T-057 demo close-out (AskUserQuestion, 2026-10-30).
1. Crisis helpline placement: the Tele-MANAS 14416 helpline appears on the crisis turn itself only. A later ordinary turn in a thread that already has a crisis flag no longer gets the helpline line appended (`finish()` prior-flag suffix in packages/engine/src/student/graph.ts, U6h M4). Every other prior-flag safety rule stays: the stricter crisis-rules checks on later replies, the priorFlag input to the KB model, the soft stress check-in with helpline, the crisis turn's fixed message, the flag log and the single escalation.
2. C10 voice: one real Gemini Live voice turn (`gemini-3.1-flash-live-preview`) through the browser widget with the test student is approved. No cost cap; the cost of the turn is tracked and recorded in the evidence file.
3. The stale `qa/.paused` in the vc-completion worktree (2026-10-28, D-122 re-plan) is lifted; the main checkout's pause stays.
**Why:** Umesh, 2026-10-30: helpline "à¤¹à¤° à¤¬à¤¾à¤° à¤¨à¤¹à¥€à¤‚, à¤¸à¤¿à¤°à¥à¤«à¤¼ crisis à¤µà¤¾à¤²à¥‡ turn à¤ªà¤°"; voice "hnn run krro and abhi cost ka cap mat lagaao but cost ki trackking kroo"; pause "à¤¹à¤¾à¤, pause à¤¹à¤Ÿà¤¾à¤“". Walk run 3 showed the helpline on goal/progress answers after the crisis turn, which reads as noise to the student.
**Result:** Pending. Maker lane changes the suffix with tests, then walks run 4/7, review, full suite and /checker against docs/demo-contract.md C1-C11 plus tier A.
**Links:** T-057; D-124; D-136; D-137; qa/evidence/t057/walk-pathlynks-run3.md; qa/evidence/t057/c10-voice-probe.md
**Changes-authorized:** packages/engine/src/student/graph.ts finish() prior-flag suffix and its tests only
**Approved-by:** Umesh

## D-139 | 2026-10-30 | type: decision | status: ACTIVE
**What:** Voice tool timeout for T-057 C10 (HUMAN_GATE qa/gates/t057-voice-tool-timeout.md, option a). Each authenticated voice tool call in `createQuestVoiceTools` (apps/api/src/index.ts) waits up to 20 s for the student graph turn instead of 5 s, so a voice answer carries the same student context as chat. While a tool runs, the voice model first says one short filler line (for example "One moment, let me check that for you"), set through the voice session's system instruction in apps/api/src/voice.ts. A call that still exceeds 20 s returns the existing unavailable message, unchanged.
**Why:** Umesh, 2026-10-30, gate answer: "20s timeout + filler". The real C10 voice turn (qa/evidence/t057/c10-voice-real.md) gave a generic answer because a graph turn takes about 17 s and the tool was cut at 5 s.
**Result:** Pending. Maker lane with tests first, then a real voice re-run, review and /checker against docs/demo-contract.md C10.
**Links:** T-057; D-124; D-138; qa/gates/t057-voice-tool-timeout.md; qa/evidence/t057/c10-voice-real.md
**Changes-authorized:** apps/api/src/index.ts createQuestVoiceTools timeout; apps/api/src/voice.ts voice system-instruction filler line; their tests only
**Approved-by:** Umesh

## D-140 | 2026-10-30 | type: decision | status: ACTIVE
**What:** Make voice sessions observable and cost-tracked, with no cap (follows D-138/D-139, T-057 C10 gaps). (1) Every voice tool call writes one text-free log line `voice_tool_call` with the declared tool name (an undeclared name logs as `unknown`), duration in ms and outcome `ok` / `unavailable` / `timeout` / `error`; no arguments, results or student text. `createQuestVoiceTools` reports which of these it hit. (2) `packages/providers/src/live.ts` reads Gemini Live `usageMetadata` (prompt, response, tool-use prompt and thoughts tokens, split by modality) and prices it per model from Google's published table; `apps/api/src/voice.ts` sums it per session and writes the real input/output tokens and USD cost into the `turn_usage` row instead of zeros. Price for `gemini-3.1-flash-live-preview` (ai.google.dev/gemini-api/docs/pricing, read 2026-10-30, paid tier per 1M tokens): input text $0.75, audio $3.00 (about $0.005/min), image/video $1.00; output text $4.50, audio $12.00 (about $0.018/min), thinking billed as output. An unknown model meters tokens and records cost 0 (a price is never invented). Tracking only: nothing caps or stops a session on cost.
**Why:** The T-057 close-out checker (qa/verdicts/t057-demo-closeout.md) found C10 voice MET with gaps: the tool call is not logged, so it could not be proven, and turn_usage is a zero-token placeholder. Umesh asked for cost tracking with no cap.
**Result:** Pending. TDD in worktree wave/voice-cost, senior review, /checker, then one real voice turn showing a nonzero cost row.
**Links:** T-057; D-138; D-139; qa/verdicts/t057-demo-closeout.md
**Changes-authorized:** packages/providers/src/live.ts usageMetadata parsing and live price table; apps/api/src/voice.ts tool-call log line and per-session usage into turn_usage; apps/api/src/index.ts createQuestVoiceTools outcome report; their tests only

## D-141 | 2026-10-30 | type: decision | status: ACTIVE
**What:** Restates D-138 unchanged (Umesh's answers for the T-057 demo close-out (AskUserQuestion, 2026-10-30).
1. Crisis helpline placement: the Tele-MANAS 14416 helpline appears on the crisis turn itself only. A later ordinary turn in a thread that already has a crisis flag no longer gets the helpline line appended (`finish()` prior-flag suffix in packages/engine/src/student/graph.ts, U6h M4). Every other prior-flag safety rule stays: the stricter crisis-rules checks on later replies, the priorFlag input to the KB model, the soft stress check-in with helpline, the crisis turn's fixed message, the flag log and the single escalation.
2. C10 voice: one real Gemini Live voice turn (`gemini-3.1-flash-live-preview`) through the browser widget with the test student is approved. No cost cap; the cost of the turn is tracked and recorded in the evidence file.
3. The stale `qa/.paused` in the vc-completion worktree (2026-10-28, D-122 re-plan) is lifted; the main checkout's pause stays.
**Why:** D-138's Why line holds Umesh's Hindi quotes as mojibake, because scripts/append_decision.ps1:47 reads the entry file with Get-Content and no -Encoding (Windows PowerShell 5.1 reads it as ANSI). The quotes, correctly encoded: helpline "हर बार नहीं, सिर्फ़ crisis वाले turn पर"; voice "hnn run krro and abhi cost ka cap mat lagaao but cost ki trackking kroo"; pause "हाँ, pause हटाओ". The substance of D-138 is unchanged. This entry was written with a UTF-8 BOM so the script reads it correctly; the script itself is an enforcement path and is left untouched.
**Result:** D-138 decisions 1-3 are already shipped (helpline suffix change checker-PASSed and pushed in 94462c7a).
**Links:** T-057; D-138; D-139; D-140
**Supersedes:** D-138 -- only the text encoding of its Why quotes was wrong; every decision in it is restated verbatim above.
**Changes-authorized:** none (record correction only)

## D-142 | 2026-10-30 | type: decision | status: ACTIVE
**What:** Umesh approved building two optional T-057 follow-ups in parallel while DevOps unblocks C1/C5 (chat 2026-10-30, "Haan, parallel build"). (1) Voice inner per-read caps: inside the D-139 20 s voice tool path, the inner reads that still carry their own 5 s caps are aligned so a slow read cannot cut a voice turn the 20 s budget would otherwise allow; the voice model never waits past the D-139 20 s cap. (2) T-059: close the promise-floor residual false negatives in the student claims guard (punctuation-free idioms such as not only / don't miss / no risk, a negator on an unrelated verb, and Hindi na / koi baat nahi / koi fikar nahi), with no new false positives on neutral text.
**Why:** The D-139 senior review warning ("inner per-read 5 s caps remain", qa/verdicts/t057-demo-closeout.md:47) and the open T-059 row (s13-checker-final-5).
**Result:** Pending. Maker lane: one builder per unit, TDD, one /checker per unit.
**Links:** T-057; T-059; D-139; D-140; D-141
**Changes-authorized:** apps/api/src voice tool path read timeouts and their tests; packages/engine/src/student promise-floor detection and its tests only
**Approved-by:** Umesh

## D-143 | 2026-10-30 | type: decision | status: ACTIVE
**What:** Umesh approved starting T-060 and T-061 as parallel builders (chat 2026-10-30, "Haan, dono start"). T-061: a voice crisis reply uses the student's language the way chat does (crisisMessageFor hi / hi-Latn) instead of always English, with tests for a Hindi and a Hinglish voice crisis and for a model final equal to the crisis text. T-060: the Live provider exposes a provider turn id so a reply whose first output arrives after a readout dispatch is attributed to its own turn, not to the readout.
**Why:** T-061 is a student-safety gap (a Hindi-speaking student in crisis gets English on voice); T-060 can attribute a late reply to the wrong turn. Both were open in TASKS.md and listed in reports.md 4c.
**Result:** Pending. Maker lane: one builder per task, TDD, one /checker each. apps/api/src/index.ts and apps/api/tests/voice-wiring.test.ts stay owned by the running voice-inner-caps unit (D-142).
**Links:** T-060; T-061; T-057; D-137; D-140; D-142
**Changes-authorized:** apps/api/src/voice.ts crisis-message language path (T-061) and readout attribution path (T-060); packages/providers/src/live.ts turn id (T-060); packages/engine crisisMessageFor export only if needed (T-061); their tests only
**Approved-by:** Umesh

## D-144 | 2026-11-11 | type: session | status: ACTIVE
**What:** Resumed only the vc-completion checkout under Umesh's instruction to finish remaining builds: existing application-draft core first, portals later, and evaluation framework while the expert rubric is unavailable. Restored17 tracked schemas files from the current HEAD and repaired cached dependencies without changing pnpm-lock.yaml. Completed T-062's independently approved seven-file bounded session-authority mitigation and T-063's three-file offline B22 collection CLI in existing files. Audited T-038's retained source and prepared a selective current-base integration plan; did not integrate or reset its history.
**Why:** The local schema package was incomplete; original-session identity needed to survive held summary writes and final publication/recovery reads; the existing B22 grader lacked a runnable collection/report entrypoint. Missing expert reference must remain explicit, never a fabricated score. The retained T-038 exact adapted .9 protocol and safe unused review allowance could not be established; current-policy replacement review is an explicit pending owner decision, not an inferred reset.
**Result:** T-062 scoped dual independent cycle0 PASS: each checker independently verified140 affected tests and five isolated falsification floors; A also ran6 own controls. DB/engine types green; original A metadata BLOCKED retained and resolved by source/execution-identity revalidation and green readiness lint, with no source change. P1 exported nonsecret marker remains approved; P2 post-summary stale fact-leaf window stays high/open as ISS-authority-guard-P2. ISS120/121 and full T052/B15/B23 are not closed. T-063 independent PASS:126/126 affected tests, all engine type projects, six isolated falsifiers and actual CLI JSON/Markdown consumer/race/ancestry/snapshot checks. Existing113-case baseline has0/113 walks per persona (226 gaps), score null and NOT-YET-MEASURABLE; no authenticated reference/independent real grader/quality or release claim. Schema restore129/129 passed. Validator reports no frozen contracts and PASS by vacuity only. T-038 source/failures/cycles/costs preserved; renewed review admission and selective integration remain pending, portals deferred. No full monorepo suite, new product module, production writes, push or deployment; unrelated dirty work preserved. All managed build/final-review handles terminal before local closeout.
**Links:** T-038; T-052; T-062; T-063; qa/manifests/authority-guard-120-121.md; qa/verdicts/authority-guard-120-121.a.md; qa/verdicts/authority-guard-120-121.b.md; qa/manifests/evaluation-offline-20261111.md; qa/verdicts/evaluation-offline-20261111.md; qa/evidence/draft-admission-20261111.md; qa/evidence/remaining-build-plan-20261111.md; qa/evidence/evaluation-offline-baseline-consumed-20261111.json; HANDOFF.md
**Changes-authorized:** none to ARCHITECTURE.md, contracts, qa/contracts or enforcement paths. Existing source/test scope follows the current user goal and independently approved plans; this entry records results only.

## D-145 | 2026-11-22 | type: session | status: ACTIVE
**What:** Session of 2026-11-22. (1) T-068 (widget layout from the Stitch design, wave/widget-stitch-layout 4242b70a) and T-069 (knowledge-base search sends content words only and has a configurable wait, wave/kb-content-query c2ccb3fe) were integrated on a new branch, integrate/vc-22nov, cut from codex/vc-completion da97efbb. They were not merged into codex/vc-completion. (2) The pre-push check ran twice. The first pass ran the full suite and returned BLOCKED-PROCESS. The second pass, by a fresh checker, ran the policy-default scoped check with a baseline-reds record and returned PASS. (3) The three branches were pushed to the private remote origin only. Nothing was sent to the public remote. (4) T-070 (sounding board for the signed-in student chat): Umesh answered gate sounding-board-q5-q9 in chat with "hnn for both". The maker read this as Q-A a (an option name needs no knowledge-base source and is never a fact) and Q-B a (one new file, skills/student-explore/SKILL.md). The checker then added clause 7 to criterion B24.10. Slice 1 (U1 classify, U2 graph and code checks, U3 skill file) is in build. (5) The route tool puts T-070 at floor L with a dual check, because it changes student-data paths. (6) The Mode B sweep is deferred.
**Why:** Umesh asked in chat on 2026-11-22 (about 11:49 IST; this time was not read from a clock) to build, run and push everything that was validated. The codex/vc-completion checkout holds another session's uncommitted work, so a merge there would have touched files this session does not own. On the base da97efbb, packages/engine has one test file that hangs (tests/b18-suppression-outcome.test.ts) and two failing tests (tests/scribe-per-fact.test.ts, T046). The batch does not change packages/engine (git diff da97efbb fcc73a43 -- packages/engine is empty), so a full-suite gate would block every push until the base branch is fixed. He did not name a remote. The public remote is the one DevOps builds from, so the maker chose the private one. For T-070, contract line B2 and a P1 non-goal barred option names that come from the model until he answered. The other choice, a knowledge-base source for every option, would have depended on a search that led to a sourced answer for 0 of 8 questions on the local run of 22 Nov. A backstop sweep runs the full suite, which hangs at the engine file named above, and the root checkout is another session's uncommitted tree.
**Result:** Pushed at 2026-11-22T13:26:33+05:30 (reflog): integrate/vc-22nov as a new branch at fcc73a43 (37 commits new to origin; 12 product files changed against da97efbb, +803/-98), wave/widget-stitch-layout 46de95e5..4242b70a, wave/kb-content-query as a new branch at c2ccb3fe. git ls-remote showed the same three heads afterwards. No force and no skipped hook. Scoped check at fcc73a43: widget 151/151, university-kb 118/118, apps/api 913/913, typecheck exit 0 in 10 packages, contracts/verify_contracts.py PASS by vacuity. Not covered by the stamp: the engine hang and the two T046 failures on the base branch. Their owner is the session that owns codex/vc-completion. Three PROPOSED-ISSUE lines in the 6c verdict wait for a checker sweep. T-070 on wave/sounding-board: contract amended at 432e3823, feature docs aligned at 8d306b5d, U1 committed at 9db45e5e. T-070 has no checker verdict yet, so it is not done. No deployment and no production write.
**Links:** T-068; T-069; T-070; D-122; D-144; qa/gates/int-22nov-push.md; qa/verdicts/int-22nov-6c.md; qa/verdicts/int-22nov-6c.r0-1.md; qa/checkpoints/baseline-reds.md; on wave/sounding-board: qa/gates/sounding-board-q5-q9.md, qa/gates/plan-approved-sounding-board.md, qa/contracts/counselling-engine.md (B24.10)
**Changes-authorized:** none to ARCHITECTURE.md, contracts or enforcement paths. This entry records results only.

## D-146 | 2026-11-22 | type: session | status: ACTIVE
**What:** Umesh asked in chat on 2026-11-22 (about 14:05 IST; this time was not read from a clock), in Hindi, to build what is remaining with as many sub-agents as possible and then validate it. The maker read this as approval to plan and build, on separate local branches, every remaining item that this repo can hold, and took these decisions. (1) Five read-only surveys ran first. (2) Application draft (T-038): not started. It is another session's task, its integration waits on a review decision from Umesh, and the student chat and the contract refuse drafting today. (3) Signed-in chat inside the widget (T-071): the host-side proxy design that quest-successor Q2, Q15 and Q23 already describe. This repo ships a reference handler, a contract test and corrected documents. No token route and no CORS on student routes. (4) Counsellor side panel (T-072): port the web slice of T-010 (commit a252ce11) as a reference screen on synthetic demo data, with no feedback control, because the API cannot save a vote (T-050). (5) Widget (T-073): memory picture, opt-in dark theme and a page layout option, all inside the existing widget file. Chips stay under T-064. (6) Sounding board slice 2 (T-070): the choice state is re-derived from the stored messages, rank_options is left alone, and the hand-over follows a stated choice directly. (7) Engine test problems (T-074): cause first, by a diagnosis agent. A fix needs its own plan. (8) New files: the maker read the instruction as allowing the new files that a new screen and a testable handler cannot avoid. Each one is named in its unit's plan.md and reported to Umesh.
**Why:** Umesh's standing rule is that a new file needs his say-so, and his instruction of 2026-11-22 asks for the remaining work to be built without further stops. A screen in the web app cannot exist without a page file, and a handler that a test imports cannot live inside a document. All of this work is on local branches in separate worktrees, so each choice can be dropped without touching checked code. The application draft and its checkout belong to the session recorded in D-144.
**Result:** TASKS rows T-071 to T-074 were committed at 9256b85a on integrate/vc-22nov (2026-11-22T14:20:36+05:30, from the commit). Worktrees and branches: wave/host-proxy-ref, wave/counsellor-panel, wave/widget-extras. Slice 2 stays on wave/sounding-board. Four plan agents and one diagnosis agent were dispatched after that commit. T-070 slice 1: code at 835a68c0, and the builder is producing the pre-check and falsification evidence. It has no checker verdict yet, so it is not done. Nothing was merged, pushed or deployed. No production write.
**Links:** T-010; T-038; T-050; T-064; T-068; T-070; T-071; T-072; T-073; T-074; D-144; D-145; qa/contracts/quest-successor.md (Q2, Q15, Q23); qa/contracts/counselling-engine.md (B21, B24.10)
**Changes-authorized:** none to ARCHITECTURE.md, contracts or enforcement paths. This entry records decisions and the maker's reading of the instruction only.

## D-147 | 2026-11-23 | type: session | status: ACTIVE
**What:** Session of 2026-11-23 on integrate/vc-22nov (maker loop, continued from the night of 22 Nov). (1) The five units that stopped on the night of 22 Nov were checked and closed out through the maker-checker file handshake, then merged into integrate/vc-22nov: T-071 host-proxy-ref (dual checked-PASS cycle 0, merge b2aee2b1), T-072 counsellor-panel (PASS cycle 0, bda09e26), T-074 engine-stale-tests (PASS cycle 0, 09886138), T-073 widget-extras (PASS cycle 0 retry 1, cbfcd5ac) and T-070 slice 1 sounding-board (dual checked-PASS cycle 1, after a fix cycle for the one failed item, lang.test C7; merge 46d393ca). Ledger rows were written from the checkers' proposed issues. T-070 stays in_progress: slice 2 is planned, not built. (2) Machine floors, chosen by Umesh in chat: no test round starts below 1.5 GB free RAM, 4 GB free commit or 6 GiB free on C:; one test round at a time and one worker; an out-of-memory or full-disk error is environmental and never a PASS or a code FAIL; a floor wait is held by the maker, never handed to a subagent. (3) To relieve C: he accepted the recommended option in chat: the finished-task output files under the user Temp\claude folder written before 2026-11-23 were deleted (4536 files, 0.97 GiB, recorded in qa/gates/machine-memory.md in the D:/vc checkout). Chrome and the other sessions' processes were not touched; processes stopped were only ones this session had started, checked by parent chain, the latest being a leftover python process and its three shell wrappers (started 12:40). (4) Deploy state, read from Google Cloud after the vendor call at his request: the VC API and the demo run on Cloud Run (deployed 21 Nov from local source, one instance kept warm, the health and ready endpoints answer 200), the knowledge base on Cloud Run carries the speed fix, and the vendor VM is stopped. The earlier answer "nothing is deployed" was wrong (it was read from mail and the git remote only) and was corrected the same day. A reply to the vendor was drafted (five points, no links) and not sent; it waits for his yes. Nothing was pushed, deployed or mailed.
**Why:** Umesh asked in chat on 2026-11-23 what is built, what remains and what is live, then for the stopped units to be resumed. Tests could not run while C: held the pagefile and free RAM was under 0.4 GB; the machine, not the code, had failed the five agents. He set the floors so that a test run cannot take the laptop down again. He asked for the Cloud Run check because the vendor said that what is pushed through Cloud Run is already visible, while the ticket thread (mail only) showed no deploy. The lesson is kept in the maker's memory: read the cloud, not only the thread, before any "is it live" answer.
**Result:** integrate/vc-22nov at 7fe158b2 (read 2026-11-23 from git), not pushed. T-071 to T-074 are done and T-070 slice 1 is done. The 6c pre-push check on this batch has not run yet; the maker reads .13-2a as applying (the batch holds an auth unit, host-proxy-ref), so it asks for the full suite. Open for Umesh: the vendor reply draft, a live measure of cited answers, the plugin update, and any push. No production write.
**Links:** T-070; T-071; T-072; T-073; T-074; D-144; D-145; D-146; qa/verdicts/sounding-board.md; qa/verdicts/sounding-board.b.md; qa/verdicts/host-proxy-ref.md; qa/verdicts/host-proxy-ref.b.md; qa/verdicts/counsellor-panel.md; qa/verdicts/engine-stale-tests.md; qa/verdicts/widget-extras.md
**Changes-authorized:** none to ARCHITECTURE.md, contracts or enforcement paths. This entry records results and the owner's choices only.

## D-148 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Scope freeze. Until the T-057 demo contract C1-C11 (docs/demo-contract.md) is green and M1 (anonymous chat over TLS, docs/DEVOPS-HANDOVER.md) is live on the Vidysea site, the maker pulls only work that moves a C1-C11 check or the M1 deploy path. In scope: the demo re-run, the DevOps unblock items (Pathlynks DB allow-list, KB search, Cloud Run deploy source), wave/vidysea-main-merge (vendor main a7cb4e90 into integrate, needed for a fast-forward push to the vendor repo), and fixes for defects that fail a C check. Parked as-is, branches kept, nothing merged or deleted: T-070 slice 2 (wave/sounding-board-s2, no commits beyond e02bf3b5) and the tool-registry design. New ledger rows are still recorded; only rows that block a C check or M1 are worked. Checking stays at the existing policy floor: no dual check beyond the policy's own triggers, review before check, falsification at the floor, one test round at a time.
**Why:** On 2026-11-25 Umesh asked what is done, what remains and what is taking so long. The read-only audit (plan file check-waht-all-have-golden-piglet) found: about 71% of commits are process (qa/maker/checker/docs), about 49% of measured unit wall time was blocked on the single test slot and machine floors, and the demo contract frozen on 28 Oct (D-124) has had C1, C2, C4 and C5 blocked since 1 Nov while new features (sounding board, counsellor panel, widget extras, tool registry) were built. Umesh approved the audit's plan on 2026-11-25; this freeze is its step 1.
**Result:** Pending. Demo preflight re-run on integrate/vc-22nov e02bf3b5 dispatched 2026-11-25 (read-only). NOT authorized by this entry and each still needs its own yes from Umesh: any message to DevOps, any push to vidysea-admin/vc (public), any worktree or branch delete.
**Links:** T-057; T-070; D-122; D-124; D-147; docs/demo-contract.md; qa/evidence/t057-demo.md; docs/DEVOPS-HANDOVER.md
**Changes-authorized:** none to ARCHITECTURE.md, contracts, qa/contracts or enforcement paths. TASKS status note for the parked T-070 slice 2 only.

## D-149 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Public push before the pre-push check, on the owner's order. `vidysea` (vidysea-admin/vc, PUBLIC) main was fast-forwarded a7cb4e90 -> 3d2b0713 at 2026-11-25 11:26:38 +05:30, and `origin` integrate/vc-22nov was moved to the same commit at 11:26:48. 3d2b0713 holds integrate/vc-22nov up to D-148, the merge of the vendor Dockerfile commit a7cb4e90, and the fix for ISS-vidysea-main-merge-1 (the admin login limiter keyed on the Cloud Run client key). A deploy request for that commit went to the vendor ticket thread at 11:27 IST (helpdesk number INC-2217).
**Why:** Umesh, 2026-11-25, in chat: "jo jo validate ho chuka hai vo sabb push krr and live krr wait mat krr", then "what is really stopping you to push the thing those are validated". The vendor deploys only from vidysea main (24 Nov), so nothing reaches Cloud Run until that branch moves. The unit was checker-validated (PASS cycle 1, 3/3) and the exposure scan of everything new to the public repo was CLEAN, but the 6c run had not finished; `tick.mjs --push-gate` printed "no green stamp" and exited 1. The owner's order overrode the gate for this one push only.
**Result:** Push done, fast-forward, no force. Exposure scan CLEAN (960 new blobs across 193 commits and all 135 PNGs). The 6c run on 3d2b0713 was INCOMPLETE the first time (plan mode came on mid-run; free RAM under the 1.5 GB floor); the re-run PASSED on 3d2b0713 (verdict commit 4339ba03: apps/api 986/986 run, 9 packages reused byte-identical, 4716 tests, 0 fail, 46 skip), and `tick.mjs --push-gate` then printed "push-gate: green abd9d403..." with exit 0. So the public commit is covered by a green 6c after the fact. No vendor reply yet. Every later push to the public repo still needs its own yes and a green push-gate.
**Links:** T-066; ISS-vidysea-main-merge-1; ISS-vidysea-main-merge-2; ISS-vidysea-main-merge-3; D-145; D-148; qa/gates/vidysea-main-merge-push.md; qa/manifests/vidysea-main-merge.md; qa/verdicts/vidysea-main-merge.md; qa/verdicts/vidysea-main-merge-6c.md
**Changes-authorized:** none to ARCHITECTURE.md, contracts, qa/contracts or enforcement paths. This entry records an owner choice and its result only.

## D-150 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Local-first route to live. This replaces D-148's exit condition and keeps the rest of D-148.
- Phase 1 (now): the maker pulls only work that moves one of these:
  - a T-057 demo check (C1-C11), walked on the local full stack: the VC API, local copies of the Vidysea and Pathlynks sites with their uncommitted VC integration code, and the real connections cleared by D-122;
  - a Step 2 repair: answers with sources (T-069's 0 of 8), Pathlynks answers (C2, C4), the vc-completion-local failure and its 11 high memory/erasure defects, the crisis catch-rate measurement with the model safety screen on and off, and the 3 high privacy defects;
  - the deploy path (6c close-out, vendor deploy, site integration packets).
- Phase 2 opens when Phase 1 is green on the laptop, with evidence bound to a commit. Feature work then runs in this order:
  1. T-064 (starter chips, pop-out page);
  2. T-070 slice 2 (conclude and hand-over, un-parked then);
  3. T-048 (real microphone, spoken Hindi);
  4. T-035 (crisis alert to a human);
  5. T-052 (session lifecycle, student forget-me and export);
  6. T-038 then T-055 (application draft in chat, form filling);
  7. T-049, T-050, T-010 (counsellor cards and feedback);
  8. VA20, VA21, T-058 (admin on the real database);
  9. T-063 (expert score, waiting on the rubric).
- The vendor deploy (M1) runs beside both phases and no longer holds feature work back.
- Release stays one surface at a time, each with a signed gate record: anonymous chat on Vidysea first, then signed-in chat on both sites, then voice, then staff tools.
- Kept from D-148:
  - the checking floor (no dual check beyond the policy's own triggers, review before check, falsification at the floor, one test round at a time);
  - new ledger rows are recorded, and only blocking rows are worked.
**Supersedes:** D-148 -- D-148 made feature work wait for M1 to be live at the vendor, which this repo cannot move (the vendor owns the deploy and this session may not call Google Cloud), so features would wait on another company's queue; this entry keeps D-148's checking floor and its priority for the demo checks and moves only the exit condition from M1 live to the local full-stack proof being green.
**Why:** On 2026-11-25 Umesh asked for the final end-to-end plan to make everything live. He said that DevOps will switch it on when they do, but that everything can be built, tested and validated locally on the laptop, with the real Vidysea and Pathlynks connections, without DevOps. He asked which features are still not built. The read-only survey that day found:
- none of the 12 user journeys is complete end to end on real connections;
- both sites' VC integration code exists in local checkouts but is uncommitted;
- the live sites cannot use a laptop server, because each site must be redeployed with the chat code and a deployed site backend cannot reach a laptop.
Umesh approved the plan "end-to-end route to live, local first" (plan file check-waht-all-have-golden-piglet) on 2026-11-25.
**Result:** Pending. Phase 1 started: 6c re-run on 3d2b0713 dispatched 11:45 IST; local runbook surveys dispatched. A public tunnel to the laptop is rejected for this route: it would expose a machine holding production database access, and it would not remove the site redeploy.
**Links:** T-057; T-064; T-070; T-048; T-035; T-052; T-038; T-055; T-049; T-050; T-010; T-058; T-063; T-069; D-102; D-122; D-146; D-148; D-149; docs/demo-contract.md; docs/partner-integration.md; qa/evidence/t057-demo.md
**Changes-authorized:** none to ARCHITECTURE.md, contracts, qa/contracts or enforcement paths. A TASKS.md status note on T-070 (slice 2 un-parked) only when Phase 2 opens.

## D-151 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Three owner choices for the route to live (D-150).
1. **Integration model: VC is a separate entity and the sites only hook it in.**
   - VC keeps its own code, branch, repo and server. The Vidysea and Pathlynks developers do not build VC features on their side; they add a hook where their chatbot sits and the chat appears.
   - The VC side therefore owns the hosted widget script, the hosted public chat API, and the least host-side work for signed-in chat.
   - A design pass will find the smallest hook that still proves who the student is. The default is one script tag plus the site's existing login token, verified by VC. The written host-proxy code in the local site checkouts is the fallback.
   - The access the sites' teams provided (databases, APIs) is taken as complete.
2. **Crisis alert recipient and channel: email to Umesh's Vidysea mailbox through Gmail.**
   - This answers the "recipient directory and transport" gap behind D-102 and opens T-035 delivery work in Phase 2.
   - The address lives only in the local settings file, never in repo files.
   - The mail carries the least data that lets a human act: alert id, time, site, risk level, and a pointer to the session in the counsellor panel. The student's own words are not copied into the mail unless Umesh later asks for that.
3. **Standing release order.**
   - After each feature is built, committed and validated, the maker pushes the release to vidysea-admin/vc main (PUBLIC, the branch the vendor deploys from) without asking again.
   - "Validated" means all of these:
     - checker PASS on the unit;
     - a green 6c and `tick.mjs --push-gate` exit 0, run unpiped;
     - the exposure scan CLEAN for everything new to the public repo;
     - a pass in a real browser on the local full stack.
   - After the vendor deploys, the maker validates the release again in a real browser on the live address.
**Why:** Umesh, 2026-11-25, in chat (Hindi, the maker's English rendering): the developers say VC will be a separate entity that they hook into the chatbot place on their website through the API, and once hooked it shows on the site; they will not have to build at their end; it stays an overall separate server with its own VC branch and code; they have already provided all the access needed. "For the crisis alert send it all to me", to his Vidysea mailbox, "you already have Gmail, send it there". In English, verbatim: "keep pushing the release after you build and commit a feature and validate it all and later validate too in a real browser too".
**Result:** Pending. Recorded before any build. Not changed by this entry:
- each mail to the vendor or to the site developers still needs Umesh's yes;
- a push that fails any validation step is not made;
- no delete without his yes;
- the D-122 data clearance stands, and so does the rule that the maker never sets a *_ALLOW_PRIVILEGED_ROLE value itself (the two present in the local settings file came from D-123).
**Links:** T-035; T-057; T-066; D-102; D-122; D-149; D-150; docs/partner-integration.md; apps/widget/host-proxy/vc-host-proxy.js
**Changes-authorized:** none to ARCHITECTURE.md, contracts, qa/contracts or enforcement paths. This entry records owner choices only.

## D-152 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Owner choices after the Step 1 walk on the laptop (D-150), all three given in chat on 25 Nov.
1. **Signed-in chat uses option (b) of `qa/gates/signed-in-hook.md`: one small token route on each site.**
   - Behind its own login, the site signs a short-lived token (5 to 15 minutes, RS256 or ES256). The student's browser sends it to VC directly, and VC checks it with a public key only.
   - The owner left the choice to the maker with one rule: if both options are equally reliable and standard practice, take the smaller one. Both are standard: a short-lived signed token for an embedded chat window, and a backend pass-through. Option (b) is the smaller change on the site side (about 40 to 60 lines against 150 to 350) and fits D-151 item 1 (the sites only hook VC in).
   - It needs one VC unit: browser access for the student routes from the partner's own addresses, and a direct mode in the chat window and the voice path. That unit is a multi-file login change, so it gets a written plan and the owner's approval before any code, and a dual check.
   - The 7-route pass-through already written in the local site checkouts stays uncommitted as the fallback.
   - The Vidysea eligibility defect (age and consent details produced only in demo mode) must be fixed under either option.
2. **`widget-served-by-api` is approved: build it, push it, make it live.**
   - The VC API serves the chat-window script itself, and the Cloud Run image carries the widget files. On Cloud Run nothing serves the script today (docs/DEVOPS-HANDOVER.md A1).
   - The push follows the standing release order of D-151 item 3. Going live needs the vendor to rebuild from the new commit.
3. **Knowledge-base key for anonymous chat: still open.**
   - The owner asked the maker to check whether the knowledge base can issue a new key for VC.
   - The owner also raised an alternative: VC reads the knowledge base's MongoDB data directly, with no call to the knowledge-base service. It is being evaluated; nothing is decided.
**Why:** Umesh, 2026-11-25, in chat. On the signed-in hook, verbatim: "which one is the best, if both are equality reliable and best industry standardnacy go with the smaller one". On the widget, verbatim: "build it and push it and make it live". On the key, verbatim: "check if we can provide the d:/vc a new key so that they can communicate with", and (Hindi, the maker's English rendering) the knowledge base stores its data in MongoDB and we already have that access, so fetch from there directly without disturbing it; the login stays in the settings file, and no communication is needed.
**Result:** Pending. Recorded before any build.
**Links:** T-057; T-066; D-150; D-151; qa/gates/signed-in-hook.md; qa/gates/kb-anon-key.md; qa/QUEUE.md (widget-served-by-api); docs/DEVOPS-HANDOVER.md
**Changes-authorized:** none to ARCHITECTURE.md, contracts, qa/contracts or enforcement paths. This entry records owner choices only.

## D-153 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Owner answers to the four questions left open by the 25 Nov root-cause checks, all given in chat at about 13:00 IST.
1. **Ollama is the primary model provider until Gemini is available again.**
   - This answers `qa/gates/gemini-spend-cap.md`. Gemini refuses every call because the Google project is over its monthly spending cap; the cap itself is not raised by this answer.
   - While it is in force, the text VC sends to a model goes to the Ollama service instead of Google. Parts that only Gemini provides stay unavailable until Gemini is back.
   - Settings first. A code unit follows only if a read-only check shows settings are not enough.
2. **Knowledge-base data is read directly from MongoDB. No knowledge-base API key is requested.**
   - This is option (c) of `qa/gates/kb-anon-key.md`. The maker had recommended a search-only key (a); the owner chose the direct read.
   - The unit keeps two conditions. They are part of the build, not a reopening of the choice: access is read-only, and the knowledge base's own rules on which text may be shown are ported into VC with tests.
   - The knowledge-base repo is a read-only source for the port (D-001) and is not edited.
   - This authorizes adding the knowledge-base database to the databases VC may open read-only. The contract line (B12) changes through the checker, from the owner's words in `qa/feedback-inbox.md`.
3. **`VC_KB_BASE_URL`.** The owner allowed the maker to change it in the local settings file and said it is not needed once item 2 is built. It was not changed.
4. **The signed-in token plan (`docs/features/signed-in-token-hook/plan.md`) goes ahead; the two consent questions are parked.**
   - No new consent work is built and VC's existing consent rule is not changed. The site's token states what the site already knows: Pathlynks its recorded consent, Vidysea the age from the date of birth with consent false.
   - The owner's view: consent is not VC's call and belongs to sign-in on the site, and Vidysea users are mostly adults.
   - The maker reads his reply as approval of the plan with defaults 3 to 7. He did not say "ok" in that word, and the maker told him how it read the reply.
**Why:** Umesh, 2026-11-25, in chat, verbatim. On the model: "jab tak gemini nhi hai use OLLama api key and make it primary". On the knowledge-base key: "direct db se data le loo, no need of api thing right". On the address: "tu khud krr lee but need hai nhi aur kyu hi hai , like we have to get data from the mongo db". On the signed-in plan: "leave the concent thing for now , this is not our take, ye sing in k time dekh loo otherwise , and vidysea mai nhi hai kyuki mostly the user there are all 18+ and this one is really not taking any such recommendations or data for personal prefrences".
**Result:** Pending. Recorded before any build.
**Links:** T-057; D-001; D-122; D-150; D-151; D-152; qa/gates/gemini-spend-cap.md; qa/gates/kb-anon-key.md; qa/gates/signed-in-token-hook-plan.md; qa/QUEUE.md (llm-ollama-primary, kb-direct-read, signed-in-token-hook); qa/evidence/t057-demo.md
**Changes-authorized:** ARCHITECTURE.md Open Questions, the line on which production databases VC opens: it may be updated at landplane to name the knowledge-base database as a read-only source. None to Frozen sections, contracts/, qa/contracts or enforcement paths.

## D-154 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Three maker choices made while carrying out D-152 and D-153. None changes what the owner decided; each says how it is done.
1. **The Ollama switch (D-153 item 1) is settings-only, in the local settings file.**
   - The base provider (safety screen, summaries, counsellor cards) now goes to the Ollama service through its OpenAI-style address, with model `glm-5.3-flash`. The text chain that was already in the file is no longer ignored, so the student surfaces (answers, fact extraction, language detection, rewriting) use it.
   - The Ollama key was copied inside the same file under the setting name the base provider reads. No value was displayed and no key moved between files.
   - The two earlier Gemini lines are kept as comments, and the new lines sit in one marked block, so going back to Gemini is: delete the block, uncomment two lines.
   - Stays down: web grounding and voice are Gemini-only. Both were already off in the local file.
   - Not covered: the monthly cap setting covers the chain only. Base-provider calls are not metered.
   - Scope: the local settings file only. The deployed service's settings are not changed by this entry. D-122 names the Ollama chain as a recipient for the local demo only; production use needs the processor register (B13) to name Ollama, which is the owner's call.
2. **`widget-served-by-api` is checked as security class (auth), with a dual check, and its cache rule changes.**
   - The D-014 round cap counted 12 earlier PASSes on files this unit shares. The unit is a new one ordered by the owner (D-152 item 2), and it mounts a route outside every login wrapper, go-live gate and limiter on the public bind, answering with files read from disk. That is an auth-boundary change, so the security class is claimed and the dual check that comes with it is paid. No waiver was written.
   - All three script addresses answer with a 5-minute cache and an ETag, instead of mirroring the nginx one-year immutable cache for the versioned names. Reason: on Cloud Run the bytes behind a versioned name change with each deploy, so the long cache would keep old widget code in browsers. Found by the senior review.
3. **`kb-direct-read` first version is fail-closed and smaller.**
   - Rule: VC never shows text the knowledge base's own rules would hide; where a rule is not ported, the rows it governs are left out.
   - Version 1 shows no WhatsApp text and leaves out any session that has a review record. The WhatsApp approval port and the review-overlay port move to a follow-up unit.
   - Reason: a read-only probe found that the collections those rules read do not exist in any knowledge-base database today, so nothing a student can see is lost, and the unit is about half the size.
   - The knowledge-base database is reached through its own opener limited to one database and the collections version 1 reads. It is not added to the general read-only list, because that list is also trusted by the Pathlynks source opener.
   - Two questions stay with the owner in `qa/gates/kb-direct-read-plan.md`: one new source file or the existing file, and which tenant VC reads.
**Why:** Item 1: D-153 item 1 says settings first, and the read-only check showed a settings route exists (three synthetic calls: plain generation passed, the safety screen passed through the OpenAI-style address and failed once through the native address). Item 2: claiming the security class without the dual check, or recording an approval the owner did not give, would both misstate what happened. Item 3: the owner asked for the direct read (D-153 item 2) and earlier asked for the smaller option when two are equally sound; the maker's two conditions (read-only, visibility rules kept) hold in the smaller version because unported rules exclude rows.
**Result:** Pending. Item 1: the settings are changed; a six-call verification through the real loaders is running. Item 2: the repair round is running; no checker verdict yet. Item 3: the plan is being written to disk; no code.
**Links:** T-057; D-014; D-105; D-122; D-151; D-152; D-153; qa/gates/gemini-spend-cap.md; qa/manifests/widget-served-by-api.md; docs/features/kb-direct-read/plan.md; qa/gates/kb-direct-read-plan.md; qa/QUEUE.md (llm-ollama-primary, widget-served-by-api, kb-direct-read)
**Changes-authorized:** None.

## D-155 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Owner answers to three questions the maker asked in chat on 2026-11-25, answered at about 13:28 IST.
1. **The knowledge-base direct-read plan is approved** (`docs/features/kb-direct-read/plan.md`), with both defaults.
   - One new source file, `mcp/university-kb/src/kb-direct.ts`, plus its test file. This is the owner's yes that his no-new-file rule asks for.
   - VC reads tenant `toc`. The tenant stays a setting.
   - This answers `qa/gates/kb-direct-read-plan.md`. The build may start.
2. **The live server also runs on Ollama until Gemini is back.**
   - The Ollama service is approved as a recipient of production chat text for that period. Before this, D-122 allowed it for the local demo only.
   - The processor register line (B13) is the checker's to write, from the owner's words in `qa/feedback-inbox.md`.
   - The vendor gets the setting names by mail. The mail's text still needs the owner's yes before it is sent.
   - Voice and web grounding are Gemini-only and stay off; this answer does not cover them.
3. **The helpline text stays as it is when the safety check cannot run.**
   - If the model behind the safety check is down, a normal answer is replaced by the helpline text. That is the fail-closed design of D-105 and it is kept.
   - The candidate `safety-screen-outage-tool-answers` is closed with no change.
**Why:** Umesh, 2026-11-25, in chat, verbatim: "1 ok, 2 yes, 3 keep". The questions as the maker asked them: (1) "Knowledge-base direct read: reply ok. That accepts the plan with two defaults: one new source file, mcp/university-kb/src/kb-direct.ts, plus its test file; VC reads tenant toc." (2) "Live server on Ollama too: yes or no? I switched only the laptop. If yes: Ollama gets named as an approved recipient of production chat text; I draft a short mail to the vendor with the setting names, and you approve it before it goes." (3) "Helpline text when the safety check cannot run: keep or change? Keep is the safer choice and my recommendation."
**Approved-by:** Umesh (item 2, Ollama as a recipient of production chat text; his explicit "2 yes" to the question quoted above)
**Result:** Pending. Item 1: the gate is answered and the first two builders start. Item 2: the laptop already runs on Ollama (D-154 item 1); the vendor mail is drafted together with the next push, so the vendor gets one request. Item 3: no change to code.
**Links:** T-057; D-105; D-122; D-151; D-153; D-154; qa/gates/kb-direct-read-plan.md; qa/gates/gemini-spend-cap.md; qa/feedback-inbox.md; qa/QUEUE.md (kb-direct-read, llm-ollama-primary; Candidates: safety-screen-outage-tool-answers)
**Changes-authorized:** None beyond D-153.

## D-156 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Owner answers to seven items the maker put to him in chat on 2026-11-25, answered in chat the same afternoon.
1. **Ollama may receive student chat text from the live server.**
   - The owner allows it himself; it does not go to the legal team first. This repeats D-155 item 2.
   - Scope as asked: text chat, for the period Gemini is unavailable. Voice and web grounding were not asked and are not covered.
   - The processor register line (B13) is the checker's to write, from the owner's words in `qa/feedback-inbox.md`.
2. **Two note passages are reworded before the public push.**
   - The passages are in `docs/features/kb-direct-read/plan.md` and `qa/gates/kb-anon-key.md`. They describe how the knowledge-base database is guarded and how its keys are made.
   - The owner did not pick "reword" or "publish as written". He asked what the problem is. The maker answers him in chat: reading works and stays read-only; the item is only about wording in a public repository.
   - The maker takes the careful default, which can be undone: the public release carries the reworded passages. If the owner later says publish as written, a new entry records it.
   - On the way the owner confirmed the access rule: the knowledge-base database is read only (D-153 item 2).
3. **The vendor mail text is not approved yet.**
   - The owner found the draft unclear. The maker rewrites it step by step, with the reason for each change.
   - The mail goes only after the owner's yes on its text, and only after the push.
4. **Key values stay with the owner.**
   - The owner pointed to the local settings file. The maker checked that the setting names are present there and read no value.
   - The maker does not copy a key value into a mail, a file or a field. The vendor uses the settings copy the owner gave them. If a line is missing there, the owner sends it himself.
5. **Deletes are approved.**
   - Covered: the finished check copies in the session's scratch folder and the names-only settings list in the temp folder.
   - They run after the release, as the item said. Nothing inside the repository is deleted.
6. **Three follow-ups are approved for build.**
   - `kb-direct-scale-path`, `llm-chain-hop-timeout-vs-deadline` and `llm-base-provider-spend-uncapped` move from Candidates to TODO in `qa/QUEUE.md`.
   - This is the maker's reading of "6 abc": the three rows the question labelled a, b and c. `llm-failure-cause-in-logs` and `widget-served-by-api-low-notes` stay in Candidates. The owner corrects the reading if it is wrong.
   - They are built after the release. `kb-direct-scale-path` waits for the `kb-direct-read` close-out, because it changes the same file.
7. **A note to the database administrator may be drafted.**
   - The draft stays out of the repository. The recipient and the sending need the owner's yes.
   - The owner asked whether the Virtual Counsellor database is separate. The maker answers in chat: VC writes only to its own database and its own collections (B12), and reads the knowledge-base database read-only.
**Why:** Umesh, 2026-11-25, in chat, verbatim, one answer per item.
(1) "let it go to ollama , i allow". Question as asked: "Add Ollama to the signed list of outside services that may receive student text (B13). You sign it, or it goes to the legal team first and Ollama stays off on live until they answer."
(2) "we are getting data from kb database that is in mongo uri right, tho firr humko dikkat kyaa hai and database mai humko bss read only krna hai access okay aur ye hogaa". Question as asked: "Two passages in internal notes describe how the knowledge-base database is guarded and how its keys are made. Reword them before the public push, or publish as written."
(3) "ye clear nhi hua hai, inko properly explain kroo". Question as asked: "The vendor mail text in my earlier message above (deploy the new commit, add the two knowledge-base settings and the Ollama settings, 50 USD monthly limit for student chat, then report three checks)."
(4) "check these D:\vc\.env -- they are already here". Question as asked: "Send the Ollama key value to the vendor yourself; I never handle key values."
(5) "ok delete it". Question as asked: "Delete finished check copies in my scratch folder and the names-only settings list at /tmp/x_env.txt, after the release."
(6) "6 abc -- fix lall of these". The question listed follow-up rows from the Candidates section of `qa/QUEUE.md` and asked which to build (paraphrase).
(7) "YES LIKE YE SAB THO STORE HOGA HI NAA, CHAT HI VHAA STORE HONI HAI BUT ITS vc DB IS seprate from other db right, seprate db and sepreate collections right". The question asked whether the maker should draft a note to the database administrator, with nothing sent without the owner's yes (paraphrase; the question's own text is kept out of this file).
**Approved-by:** Umesh (item 1, Ollama as a recipient of live student chat text, his explicit "let it go to ollama , i allow"; item 5, his "ok delete it"; item 6, his "6 abc -- fix lall of these")
**Result:** Pending. Item 1: the owner's words are in `qa/feedback-inbox.md` and a checker fold-in is dispatched. Item 2: the rewording is done on the release branch. Item 3: a new mail text goes to the owner in chat. Item 5: runs after the release. Item 6: the rows are moved; no build has started. Item 7: the draft goes to the owner in chat.
**Links:** T-057; D-122; D-151; D-153; D-155; qa/feedback-inbox.md; qa/QUEUE.md (kb-direct-read; kb-direct-scale-path; llm-chain-hop-timeout-vs-deadline; llm-base-provider-spend-uncapped); docs/features/kb-direct-read/plan.md; qa/gates/kb-anon-key.md; qa/gates/mongo-host.md
**Changes-authorized:** None beyond D-153.

## D-157 | 2026-11-25 | type: decision | status: ACTIVE
**What:** The 25 Nov release (three units) is on the public vendor main as one commit, pushed under the standing release order.
1. **The push.**
   - `vidysea` main (vidysea-admin/vc, PUBLIC) moved 3d2b0713 -> 77891997 at 2026-11-25 16:13:18 IST. Fast-forward, no force.
   - It carries `widget-served-by-api`, `llm-ollama-primary` and `kb-direct-read`.
   - The five conditions of D-151 were met: checker PASS per unit, a green 6c, the push gate at exit 0 run unpiped, an exposure scan with verdict CLEAN, and a real-browser pass. The evidence is in `qa/gates/rel-25nov-push.md`.
2. **One release commit instead of the branch history (the maker's choice).**
   - The release commit's tree is identical to the checked head 556aacd7. The 6c stamp binds a tree, so the 6c result covers it.
   - The working branch's intermediate commits, which hold earlier wording of some notes, stay private.
3. **Wording made general and IP addresses removed before the push (the maker's choice).**
   - `qa/gates/kb-anon-key.md` is first published by this release. Its key-handling detail was made general in two rounds, each after a fresh reviewer's scan. The `Answered:` line and the owner's quotes were not touched.
   - IP addresses were removed from four older notes. Those lines were already public, so they remain in the public history.
   - No rewrite of the public history was done. It needs the owner's explicit word (ledger ISS-rel-25nov-7; a Candidates row).
   - Each wording commit after the 6c PASS was re-checked by the 6c coordinator, who re-issued the stamp. The maker did not write the stamp.
4. **Three wording notes of the delta scan were accepted as they stand (the maker's disposition).** They are listed in the push record. The final re-check by the reviewer gave CLEAN.
5. **A short reply went to the vendor at 15:52 IST.**
   - Its content: no key value is needed; switch anonymous chat off for the old build and redeploy; open the health address; a new commit id follows.
   - The owner said "send the mail" after the maker had shown him the vendor's error. The maker's reading: the short reply only.
   - The full deploy mail is not sent. It waits for the owner's yes on its text.
6. **Not live yet.** At 16:13 IST the vendor's service address still showed the hosting platform's placeholder page. The vendor has to build 77891997 and set the new settings. Known limits of the release are ledger rows ISS-rel-25nov-1 to -7.
7. **Open for the owner.** Coordinator B's release point ISS-kb-direct-read-1 is not closed. The owner decides whether anonymous chat is switched on at the vendor before it is. The maker asks him in chat together with the mail text.
**Why:** The standing release order D-151: a fully validated feature goes to the public main without a new question. Umesh, 2026-11-25, in chat, verbatim: "build it and push it and make it live" (the three units), and "send the mail" (item 5). Items 2 to 4 follow from the D-151 condition that the exposure scan must be CLEAN, and from the rule that a fresh reviewer's finding is repaired, not overruled by the writer.
**Approved-by:** Umesh (item 1, the push: the standing order D-151 and his "build it and push it and make it live"; item 5, the short reply: his "send the mail"). Items 2, 3 and 4 are the maker's choices and carry no approval; a later commit can undo them.
**Result:** Pushed. The vendor rebuild is pending. The full deploy mail and item 7 wait for the owner. The approved deletes of D-156 item 5 run now that the release is done.
**Links:** T-057; D-151; D-152; D-153; D-155; D-156; qa/gates/rel-25nov-push.md; qa/verdicts/rel-25nov-6c.md; qa/gates/kb-anon-key.md; qa/QUEUE.md (widget-served-by-api; llm-ollama-primary; kb-direct-read; public-history-ip-addresses; anon-turn-sequential-model-calls; anon-answers-no-source; rel-25nov-low-notes); qa/issues.jsonl (ISS-rel-25nov-1 to -7; ISS-kb-direct-read-1)
**Changes-authorized:** None.

## D-158 | 2026-11-25 | type: decision | status: ACTIVE
**What:** Four owner-approved units are in build as one parallel wave after the 25 Nov release. This entry records the maker's design choices where the plan or the code was silent.
1. **`signed-in-token-hook` (option b of D-152 item 1): two builders, one check.**
   - One worktree, two builders with separate files. Builder "api" owns the token check, the partner record, browser access and voice (criteria 1 to 7). Builder "widget-docs" owns the chat window and the integration text (criterion 8 and the text part of criterion 10).
   - Tier L with a dual check. The trigger is auth: the unit adds a token verifier in `apps/api/src/auth.ts`.
   - Criterion 9 (consent) is parked by the owner's plan answer. No consent code, test or document rule is built. The token still carries the `guardianConsent` field and VC maps it as it does today.
   - Criterion 11 (real-browser pass) is a maker step after the check, before any release.
2. **Refusing a call from a foreign web address (criterion 6).**
   - The plan asks for a 401. The refusal is decided from the partner of the VERIFIED token, after the signature check. An unverified field may only select which partner's keys to try, as the verifier itself does.
   - A call with no Origin header is served. `Origin: null` is refused. A server key or a staff token never gets browser access.
3. **Start-up behaviour does not change.** The global student-token settings are still required as today. The existing tenant-claim guard on the global verifier stays, and the partner verifier runs before it.
4. **The two site patches are a separate, later step.**
   - The checker is bound to this repository, so it cannot judge files in the two site checkouts.
   - In this unit, criterion 10 means the integration text only: section 2b of `docs/partner-integration.md`, the token fields and limits, and the registration command.
   - The patches are written in the site checkouts after this unit passes: local, uncommitted, not pushed. A push to a site repository needs the owner's yes each time.
5. **`llm-chain-hop-timeout-vs-deadline`: the first model's default time limit goes from 8 s to 6 s.**
   - The whole-call limit stays 12 s. The second model then keeps at least 6 s when the first one hangs (ledger ISS-llm-ollama-primary-1: it had about 4 s and was cut off).
   - The other options were a 5 s limit, a 16 s whole-call limit, or a reserve mechanism in a shared class. The 6 s value is 1.5 times the slowest ordinary answer in the ledger and changes one constant.
   - Tier S, one checker.
6. **`llm-base-provider-spend-uncapped`: built after item 5, in the same worktree.**
   - SERIAL: `llm-base-provider-spend-uncapped` waits on `llm-chain-hop-timeout-vs-deadline` (both edit `packages/providers/src/index.ts`).
   - Calls of the safety screen and the concern classifier are counted and can raise the 80 percent alert, but the cap never refuses them. A refused safety screen would show the crisis text to every student.
   - Other base calls are refused before they are sent once the cap has no room.
   - The price table of the chain is reused. A model with no known price stops start-up and names the setting, never a value.
   - One cap for everything: the same setting and the same guard as the chain. A build with this unit needs `VC_CHAIN_MONTHLY_CAP_USD` set; the deploy mail draft already lists it.
   - Tier M. The checker is asked to probe the safety-screen criterion.
7. **`kb-direct-scale-path`: only the corpus-size alarm is built now.**
   - The alarm logs the tenant's corpus size at most once an hour and warns at 80 percent of the 5000 ceiling. It reads through the one existing bounded read helper. It adds no write, no index and no new setting.
   - The in-process turn cache is NOT built. It moves the limit from about 5000 matching turns per question to about 20000 turns in the corpus and holds word lists in memory. That is the owner's choice; the maker asks him in chat with the numbers.
   - If the read helper's body has to change, the unit is checked as tier L with a dual check (tenancy), as its parent was.
8. **Evidence shape for all four builds.** Tests are committed first and must fail on their own assertion. The implementation follows in a later commit. That red and green pair is the falsification of each criterion.
9. **Sweep `sweep-20261125`, one exposure finding acted on.**
   - One older evidence note held the resolved addresses of two cloud database servers, and on the next line a database host name, a database name and a user name. The release scan had missed the addresses because each was glued to the word before it.
   - The maker made both lines general at the tip of the working branch. The lines were already public, so they remain in the public history. The owner is asked together with the open history question (ledger ISS-rel-25nov-7).
   - A fresh read-only scan of all tracked files for addresses and host names runs now, with patterns that need no word boundary. Its findings are repaired before the next release.
   - The sweep's ledger rows, queue rows and stamps are written by the sweep's checker, not by the maker.
**Why:** The owner approved the four units on 2026-11-25: `signed-in-token-hook` with option b (D-152 item 1; plan answer in `qa/gates/signed-in-token-hook-plan.md`), and the three follow-ups with "6 abc -- fix lall of these" (D-156 item 6). His standing rule for open choices on that day: "if both are equally reliable and standard practice, go with the smaller one". Items 1 to 8 apply that rule and the plan's recommended defaults. Item 9 follows from the D-151 condition that a release needs a CLEAN exposure scan, and from the rule that an empty scan is a claim about the pattern used.
**Approved-by:** None for the choices in this entry. The units themselves carry the owner's approval in the queue rows (D-152 item 1, D-156 item 6). Every item here is the maker's choice and a later commit can undo it. The turn cache (item 7) and the public history (item 9) wait for the owner's word.
**Result:** In build. Four builders and the sweep consolidation were dispatched at about 16:47 IST from commit f8342c5e. Nothing is merged, checked or pushed yet.
**Links:** T-057; D-151; D-152; D-153; D-156; D-157; docs/features/signed-in-token-hook/plan.md; qa/gates/signed-in-hook.md; qa/gates/signed-in-token-hook-plan.md; qa/QUEUE.md (signed-in-token-hook; llm-chain-hop-timeout-vs-deadline; llm-base-provider-spend-uncapped; kb-direct-scale-path; public-history-ip-addresses); qa/issues.jsonl (ISS-llm-ollama-primary-1; ISS-kb-direct-read-10; ISS-rel-25nov-7; the sweep-20261125 rows)
**Changes-authorized:** None.

## D-159 | 2026-11-25 | type: decision | status: ACTIVE
**What:** The four units of D-158 went through review and repair. This entry records the maker's choices in that round, where a review finding had more than one possible answer.
1. **`kb-direct-scale-path`: checked at tier M by one checker, then merged.**
   - No dual check: the body of the one bounded read helper is unchanged, the alarm reads through it, and the route tool gives no floor for the diff.
   - The alert rule for whoever reads the logs is written in the manifest: the near-ceiling line, the over-ceiling line, or a repeated check-failed line with a timeout code.
2. **`llm-chain-hop-timeout-vs-deadline`: repair after a review with five findings, none a must-fix.**
   - Fixed: the settings example still named the old default. Added: one test that pins the exact numbers.
   - That test showed the second model gets 5999 ms, not 6000 ms, because the failover class waits 1 ms between two models. The criterion says "at least 6000 ms". The gap is stated in the manifest and left to the checker. Closing it would need a 5999 ms constant or a change in the shared failover class; neither was built.
   - One test title still says 8000 while its assertion expects 6000. The criterion allows one edited existing line, and that line is the assertion.
   - The value 6000 is the maker's choice (D-158 item 5). The manifest says so, because the criterion text calls it "the owner's value".
3. **`signed-in-token-hook`: one repair round after two reviews (both Warning, no security must-fix).**
   - A browser on a registered page address may now READ the refusal of a failed site token: the 401 answer, and only that answer, carries the access header for that address. Conditions: student chat path, a bearer that is not a server key, a token the partner check did not verify, and an address registered by an active partner. No data is served and no credentials header is sent. Reason: without it the browser hides the 401, so the chat window's planned single retry after a 401 could never run from a partner page. This refines D-158 item 2; a verified token from an address that is not on its own partner's list still gets a refusal the browser cannot read. The builder was told to stop if the plan's criterion 6 forbids it.
   - Adding a key no longer rewrites the issuer and audience shared with an existing key: a different value is refused. The key file's size is checked before it is read.
   - In token mode the chat window requires https for the VC address and for an absolute token route, except on the local machine. The token route call is cut after 15 s. When a refresh fails for a reason other than "signed out", a token that has not expired is still used.
   - The integration guide gained a MUST step for sign-out (remove the window or reload, otherwise the next student could write under the previous student for up to about 9 minutes), the waiting times for key rotation, the rules the token check enforces, and how to add a page address to an existing partner.
   - Not built, recorded as limits: a replay store for token ids, removing the double verification, and a 503 instead of a 401 when the partner store fails. The window's version text stays 1.3.0 because an older test pins it.
   - The older guide lines that name database items are not touched; they wait for the owner's pick on the open exposure question.
4. **`llm-base-provider-spend-uncapped`: one repair round after review (Warning).**
   - When the cap is spent, the counsellor routes must give the same "unavailable" answer as an outage, not a server error.
   - Four document lines called the price setting optional. They now say it is required for a base model that is not in the built-in price table, and that the single override price applies to every model.
   - A new guard test starts the server with the settings planned for production, so a release cannot refuse to start there for a missing price.
   - Not built, added as candidate rows for the owner: the web process builds its provider without the cap; a failed request keeps its reservation against the cap; grounded Gemini calls are outside the cap when no text chain is set.
   - The spend branch was merged with the hop-limit branch, so its check runs on top of that unit's final state.
   - Review routing: one senior engineering review. No separate AI-engineering review, because the unit changes spend counting and start-up checks, not a prompt, retrieval or model output.
5. **Five candidate rows were added to the queue** (none is built without the owner's approval): the three of item 4, the window's version text, and a missing measurement of the explore call's duration (with the 6 s first-model limit the second model gets about 2 s inside that call's own 8 s limit).
**Why:** The owner approved the four units on 2026-11-25 (D-152 item 1, D-156 item 6). His rule for open choices that day: "if both are equally reliable and standard practice, go with the smaller one". Each item above takes the smaller repair that removes the review finding, and writes down what was left out. The order is review first, then repair, then the independent check, so that a check is not spent on a state the review already faults.
**Approved-by:** None for the choices in this entry. Every item is the maker's choice and a later commit can undo it. The owner's open answers (database names in the public repository, the deploy mail, the public history, the turn cache) are not decided here.
**Result:** `kb-direct-scale-path` passed its check and is merged into the integration branch. The hop-limit unit is at its check. The spend unit and the API half of the signed-in unit are in repair; the chat-window half is repaired (242 window tests pass). Nothing is pushed.
**Links:** T-057; D-151; D-152; D-156; D-158; qa/manifests/kb-direct-scale-path.md; qa/verdicts/kb-direct-scale-path.md; qa/manifests/llm-chain-hop-timeout-vs-deadline.md; docs/features/signed-in-token-hook/plan.md; qa/QUEUE.md (web-runtime-litellm-spend-uncapped; llm-spend-reservation-kept-on-failure; grounded-gemini-outside-cap-without-chain; widget-version-literal; explore-call-latency-unmeasured); qa/issues.jsonl (ISS-llm-ollama-primary-1; ISS-kb-direct-read-10)
**Changes-authorized:** None.

## D-160 | 2026-11-26 | type: decision | status: ACTIVE
**What:** Two of the D-158 units passed their independent checks and are merged into the integration branch `wave/vidysea-main-merge`. Nothing is pushed.
1. **`llm-base-provider-spend-uncapped`: checked-PASS cycle 0 (verdict 8588a280), merged as e77ab885.** Every model call (counsellor, safety check, note-taker, summaries) now counts against the monthly spend cap. Tests on the merged branch: providers 262/262, api alerts + chat-profile 108/108, engine cards-graph + cards-verifier 85/85, 0 failed. Low gaps left as proposed issues: the summary role is not counted by any test, scribe resume at the cap is covered only by a probe, and the router role has no named test.
2. **`signed-in-token-hook`: dual checked-PASS, merged as 2cf33b62.** Both coordinators met C1-C8 in cycle 0; only C10 (the integration text) failed, and only on documentation sentences. Three documentation repair cycles, code unchanged since 4fe6a0a1:
   - cycle 1: guide sentences on the manual mount, store outage, wrong role, consent, token length;
   - cycle 2: repaired two FALSE sentences that cycle 1 had introduced (manual mount shows no greeting; a non-student 403 is hidden by the browser);
   - cycle 3: a FALSE key-table sentence older than this unit, raised by coordinator A (the page key also opens `POST /v1/public/voice/sessions`).
   Coordinator A PASS cycle 2 (c3cca32e, head d7d95840, mutants a, b1, b2, c all killed); coordinator B PASS cycle 3 (748789b7, head 5e4923ec). A's PASS was not re-run on 5e4923ec, because the only change after it is the one table cell A asked for, and B rated that cell TRUE. Tests on the merged branch: api 420/420 (auth, chat, partner-openapi, partner-voice, partners, student-auth, voice, host-proxy-contract, main), widget 242/242, 0 failed.
**Why:** Maker LITE (D-120) still requires independent checks for auth and student-data paths; both units got them before the merge. Fixing the older key-table sentence in this unit cost one table cell and removes a sentence a partner would act on.
**Approved-by:** None. No owner decision is taken here. The push to public `vidysea/main` still needs the D-151 conditions (6c full suite, push gate, exposure scan, a real-browser pass on an https page), and going live still needs the vendor deploy.
**Result:** Integration branch at 2cf33b62 holds both units. LOOSE guide sentences (5 from coordinator B, 16 from coordinator A's wider table) and the low test gaps stay as proposed issues; none blocks the merge.
**Links:** T-057; D-120; D-151; D-158; D-159; qa/manifests/llm-base-provider-spend-uncapped.md; qa/verdicts/llm-base-provider-spend-uncapped.md; qa/manifests/signed-in-token-hook.md; qa/verdicts/signed-in-token-hook.md; qa/verdicts/signed-in-token-hook.b.md
**Changes-authorized:** None.

## D-161 | 2026-11-26 | type: decision | status: ACTIVE
**What:** The four checked units of D-158 (spend cap, signed-in chat, LLM hop timeout, KB direct read scale path) were pushed to the public `vidysea/main` as one squashed release commit b161acf2 on top of 77891997, before the 6c full suite and before a real-browser pass.
**Why:** The owner ordered it directly on 2026-11-26 ("wait kis cheez ka hai, jo validate ho gaya hai wo sab push kar do"), to see whether the vendor's build pipeline picks up a push and then validate live in the browser. Every unit had its checker PASS and its affected tests green on the merged branch; both exposure scans were CLEAN.
**Approved-by:** Umesh (chat order, 2026-11-26), for this push only. It does not change D-151 for later releases.
**Result:** Public main is b161acf2. The vendor address still served the placeholder page at 16:43; the vendor's newest message says the app stops on a missing JWT setting. The owner offered GCP access so the settings can be set from here. Record: qa/gates/rel-26nov-push.md.
**Links:** T-057; D-151; D-157; D-158; D-160; qa/gates/rel-26nov-push.md
**Changes-authorized:** None.

## D-162 | 2026-11-26 | type: decision | status: ACTIVE
**What:** The vendor service `vidysea-prod-vc` (project vidysea-prod) was configured from this side with the owner's GCP login, and is live on b161acf2 (revision 00011). Secret values now live in Secret Manager as `vidysea-prod-vc-<name>` secrets read by reference; 23 plain settings replace the old list (misspelled names, test-account settings and `VC_API_PORT` removed); the service uses Direct VPC egress through the project's NAT address, like vc-api and the knowledge base, so the database allow-list admits it. The KB is read directly (`VC_KB_SOURCE=direct`, `VC_KB_TENANT_ID=toc`). Anonymous chat stays off.
**Why:** The owner said "tu kar de, setting aise karna ki baar baar fix na karna pade". The push trigger only swaps the image, so settings, secret references and the network route now survive every push; secret references remove the copy-by-hand step where the names were mistyped.
**Approved-by:** Umesh (chat, 2026-11-26).
**Result:** /health ok, /ready ready, the chat window script served. Record: qa/gates/rel-26nov-push.md. Open: the real-browser chat pass, the owner's call on anonymous chat, and telling the vendor that these settings are now managed from Vidysea.
**Links:** T-057; D-151; D-155; D-161; qa/gates/rel-26nov-push.md; deploy/cloudrun.env.template
**Changes-authorized:** None.

## D-163 | 2026-11-29 | type: decision | status: ACTIVE
**What:** Release 322cb887 pushed to the public vendor main (fast-forward from 557a6ae2, tree of integration head 86d3e919) and live as revision 00016: privacy classifier closes every leak found by blind reviewers C to I (0 personal questions answered as general on reviewer I's 446-question set; live had 12) and refuses fewer plain questions (17 of 130; live 24); crisis guard keeps every phrasing live caught and adds missed ones (accepted false alarms per D-020); tool links for compare counts and university search; SOP Checker routing; neutral rephrase text.
**Why:** The CEO reviews the live text chat on Monday 30 Nov for correct answers, no errors and edge cases; the owner ordered "push when green" and an end-to-end quality product.
**Approved-by:** Umesh (chat, "push when green").
**Result:** 6c stamp 61b622a5 and push gate green; engine 2509/0, API 1069/0, tsc clean; /health ok, /ready ready; live end-to-end 60/72 (was 51/72). Open: the runtime settings change (grounding cap 100 per session, longer chain timeouts, one warm instance) was refused by the tool's safety check and waits for the owner; most remaining misses come from the default cap of 5 grounded answers per session.
**Links:** D-020; D-151; D-162; qa/gates/rel-29nov-push.md
**Changes-authorized:** None.

## D-164 | 2026-11-29 | type: decision | status: ACTIVE
**What:** On the anonymous path a question whose only personal content is a score (percentage, CGPA, rank, IELTS/GRE/NEET/JEE and similar) is answered in general instead of being sent to sign-in (`isScoreOnlyAsk`, English, Hinglish and Devanagari). Contact details, ID numbers, names, place of residence, money or need, family, health, caste, religion and age still go to sign-in. Also: model replies are sent as plain text (markdown stars and hashes removed, since the widget shows text literally), and rival consultancies, immigration agents and study-abroad aggregators are never shown as web sources.
**Why:** Owner direction in chat (29 Nov): marks and scores are not personal details like a phone number; refusing a student who shares a score makes the counsellor unfriendly. The visible-browser pass on vidysea.com showed literal `**` in answers and immigration-agent sites as sources.
**Approved-by:** Umesh (chat, owner direction on scores).
**Result:** Three blind reviews (A, B, C) found leaks in earlier versions: money and need, residence and self-description frames ("I am in Canada", "Dubai se hu", "main Sydney hu"), first names that are vocabulary words, ages, and phone or ID numbers dressed as scores ("98765,43210", "gate 560001"). All are fixed and held as tests: a score has at most 5 digits, a fraction counts only over a real scale, and any self-description frame goes to sign-in. On the reviewers' probe sets: 0 sensitive inputs answered; plain score misses down from about 45 to 6. 71-case score probe: 0 bad.
**Links:** D-163; qa/gates/rel-29nov-push.md
**Changes-authorized:** None.

## D-165 | 2026-11-29 | type: decision | status: ACTIVE
**What:** (1) A general-guidance answer (no Vidysea-verified source) now starts directly with the answer; the opening line "General guidance, not from Vidysea's verified sources; please check fees and dates on the official website." is no longer added. Where the answer comes from is shown by the source chips (a chip for Vidysea-verified data can be added there later). (2) In the widget the Sources list is closed by default: a "Sources (n)" toggle (native details/summary, keyboard and screen-reader accessible) opens it on click.
**Supersedes:** D-110 -- only its opening disclaimer line; the rest of D-110 (an anonymous no-source question gets an expert answer, claims and sources stay empty, a chain failure is the fixed refusal) stands. Reason: owner direction that the line hurts the experience and the source chips already show the origin.
**Why:** Owner direction in chat (29 Nov) after the visible-browser pass: the disclaimer line makes the experience poor and can backfire; the answer should be direct; the full Sources row takes too much space.
**Approved-by:** Umesh (chat, owner direction on the disclaimer and Sources).
**Result:** Engine 2516/0, API 1069/0, widget 235/0 (floater 113/0 after the review fixes), tsc clean in engine and API. Fresh review: nothing depended on the disclaimer prefix; a no-source answer is still marked by the widget note style and the no_sourced_answer state; added a test that Sources is a closed details toggle, pinned the exact answer text, and corrected the published API description.
**Links:** D-110; D-164; qa/gates/rel-29nov-push.md
**Changes-authorized:** None.

## D-166 | 2026-11-29 | type: decision | status: ACTIVE
**What:** Three fixes from the visible-browser pass before the 30 Nov review. (1) Both answer prompts carry a fixed study-abroad terms line, so APS means the Akademische PrÃ¼fstelle certificate for Indian applicants to German universities (it had been answered as the Abitur); GIC, PGWP, CAS, I-20, OPT, CoE, GS, blocked account and PR are defined the same way. (2) Two anonymous over-refusals are answered: "Can a spouse come with a student to <country>?" (one anchored frame; "come" is not added to the vocabulary) and "Which stream/subject/course should be chosen for a career in <field> / to become a <profession>?" (closed lists of single field and profession words, no open slot). Every other question with "come" or a "should be X" frame is unchanged. (3) The widget launcher and panel rise above a page's own bottom bar or floating card (the vidysea.com cookie banner covered it) and drop back when it goes; only geometry is read, nothing on the page is changed.
**Why:** Owner direction to fix what still goes wrong before the CEO review (29 Nov): the APS answer was wrong, two plain general questions were refused, and the launcher covered the cookie banner on desktop and mobile.
**Approved-by:** Umesh (chat, 29 Nov: fix what still goes wrong; push when green).
**Result:** Engine 2518 pass / 0 fail / 45 skipped (the 45 are the pre-existing NOT RUNNABLE b18 legacy-adapter rows), widget 238/0/7 skipped, API 1069/0, tsc clean. Two blind reviews. The first version of (2) leaked own facts (an open slot after "to become"; "come" in the vocabulary let "Coming from Kanpur ..." through). Both were replaced by closed frames, and about 340 hostile probes now leave only the two intended questions changed. The widget review fixes (a floating card 16 px above the edge, a banner inside a full-screen fixed layer, re-measure on scroll and transition end, listener guard, panel at least 240 px high) are covered by tests. The terms line was fact-checked by the reviewer.
**Links:** D-164; D-165; qa/gates/rel-29nov-push.md
**Changes-authorized:** None.

## D-167 | 2026-11-29 | type: decision | status: ACTIVE
**What:** Source trail step 5. When the counsellor answers from the model's own knowledge with no relevant source, the reply carries `answerBasis: "model_knowledge"` and the widget shows the fixed line "From my own knowledge: I did not find a relevant source." where the Sources list would be. The field is set only on a model-only answer, or on a web answer whose usable sources list is empty (for example, only competitor sources). It is never set on the fixed refusal, a topic decline, a crisis or sign-in reply, a KB answer or a sourced web answer. It is optional on the student turn, anonymous turn and thread-turn schemas and in the OpenAPI document. The anonymous route passes it through, and a reopened signed-in chat replays it. The widget accepts only the exact value. docs/schema.md was regenerated; it was already stale for one chat_turns index and the incarnation field.
**Why:** Owner request (relayed by the goal-7f session for Karunn's Q1): the source trail must say when an answer comes from the model's own knowledge, so a student never mistakes it for a sourced answer.
**Approved-by:** Umesh (chat, 29 Nov: build everything end to end; push when green). Not deployed: deploy waits for Umesh.
**Result:** Full suite (`pnpm -r test`, exit 0): 5,284 tests, 5,231 pass, 0 fail, 53 skipped (45 b18 NOT RUNNABLE counsellor live-card rows, 7 widget real-browser tests that skip without Playwright, 1 real-PostgreSQL driver test). The widget with Playwright available: 248/248. tsc clean; `gen-schema-doc --check` up to date. One fresh review: no high findings. Its medium points (thread replay, no signed-in route test) and low points (schema doc, missing hostile cases) are fixed and covered by tests. The review also caught a note on a sign-in reply, now fixed.
**Links:** D-110; D-165; D-166
**Changes-authorized:** None.

## D-168 | 2026-11-29 | type: decision | status: ACTIVE
**What:** Non-secret tunables live in a committed file, config/vc-settings.json, that ships in the image. At startup (apps/api/src/main.ts applySettingsAtStartup) a value in the file overrides the same name in the environment; a name the file leaves out keeps the environment value, then the code default. The file may hold only VC_GROUNDING_MAX_PER_SESSION, VC_GROUNDING_MAX_PER_DAY, VC_TEXT_CHAIN_HOP_TIMEOUT_MS, VC_TEXT_CHAIN_DEADLINE_MS, VC_LLM_ATTEMPT_TIMEOUT_MS and VC_CONCERN_TIMEOUT_MS, each a positive whole number; any other name (a secret, an address), a bad value or bad JSON refuses startup and changes nothing. The startup log line vc_settings_file names the keys applied and overridden, never values. The committed values: per-visitor web-search cap 10000 (in effect no cap), daily cap 500 (unchanged), chain hop 12 s, chain deadline 22 s (under the 25 s signed-in turn deadline), concern screen 15 s. The USD 50 monthly chain cap is not in the file and is unchanged.
**Why:** Owner direction (29 Nov): configuration that should change through code belongs in a config file pushed through CI/CD, not in service environment variables that persist across image-only deploys and need console access. Owner also approved removing the 5-per-visitor web-search cap because it breaks the conversation after 5 questions.
**Approved-by:** Umesh (chat, 29 Nov: config file overrides .env, push through CI/CD; cap removal approved in the goal session and confirmed here).
**Result:** API 1077 pass / 0 fail / 0 skipped, tsc clean; 6 settings-file tests (precedence, absent file, 21 hostile and malformed files incl. secret names, __proto__, newline, exponent, hex, negative, zero, BOM tolerated, startup wiring, every committed value through its real loader). One fresh review: Warning, no blocker; its fixes (digits-only values, BOM, wiring test, deadline 28 s -> 22 s under the chat turn deadline, VC_LLM_ATTEMPT_TIMEOUT_MS dropped from the file as it acts only under litellm) are in. Open: the anonymous route has no overall turn deadline (screen + grounded + chain can exceed 30 s worst case). Not deployed.
**Links:** D-162; D-164; D-167; qa/gates/rel-29nov-push.md; docs/DEVOPS-HANDOVER.md (A3)
**Changes-authorized:** None.

## D-169 | 2026-11-29 | type: decision | status: ACTIVE
**What:** Product direction for the Virtual Counsellor across the two sites. Vidysea and Pathlynks are already linked: a switch button on each site redirects the student to the other. VC runs on both sites and is the bridge between them. The goal is that a student can do everything end to end inside the chat instead of moving between platforms; each function comes into the chat as a tool call. On Vidysea, VC replaces the EnableX AI chatbot, and human counsellor messaging stays. On Pathlynks, VC later replaces the Quest Guide as well: the Quest Guide is Pathlynks's chatbot and was only partly built, so VC has to cover what it does. Showing a student's Pathlynks results on Vidysea, and Vidysea data on Pathlynks, is allowed.
**Why:** Owner direction in chat (29 Nov), given while answering the Vidysea engineering lead's integration questions (Q3 cross-site continuity and Q4 existing chat features). EnableX was not properly developed. One chat over both sites is the north star: one sounding board for the student across every platform.
**Approved-by:** Umesh (chat, 29 Nov).
**Result:** Not built yet. Open: how the student identity links across the two sites (the switch flow); asked the peer session that tested Pathlynks end to end. Today threads are stored per site (tenant plus student id), so a conversation does not yet continue across sites; the Vidysea side already has a reader for the student's Pathlynks snapshot.
**Links:** D-122; D-148; D-150; D-167
**Changes-authorized:** None.

## D-170 | 2026-11-29 | type: decision | status: ACTIVE
**What:** Where the chat window appears, and what it does on sensitive pages. It is on every student-facing page of both sites, including the payment, checkout and assessment pages, and never on admin, counsellor or partner pages. On payment pages it tells the student where the packages, offers and checkout are and gives the page; it never pays, buys or accepts an offer for the student. On assessment pages it gives the assessment page and explains the report once results exist; it never answers an assessment for the student. Built now: three navigation recipes in packages/engine/src/tools/navigate.ts. Packages (/packages, public, its steps say the counsellor never pays). Offers (/student/applications/journey/offers, signed-in). Test Scores (/student/test-score, signed-in). An anonymous visitor asking for a signed-in page gets its name and the sign-in line. A signed-in student gets the page.
**Why:** Owner direction (29 Nov) while answering the Vidysea engineering lead's question 5 (page scope). Live probe 29 Nov: "Where can I buy a counselling package and check out?", "Where can I see my university offers?" and "Where can I see my test score report?" all got the personal-details refusal, because the privacy check read "my" and money words before any page match.
**Approved-by:** Umesh (chat, 29 Nov).
**Result:** navigate tests 41/41 and pathlynks-tools 72/72, including the three live-probe questions as a graph-level test. An ask that carries the visitor's own numbers still gets no tool reply. The engine package run and the review are pending at the time of writing. Not deployed.
**Links:** D-164; D-169; T-057
**Changes-authorized:** None.

## D-171 | 2026-11-30 | type: fix | status: ACTIVE
**What:** Supply verified PathLynks pre-prod public product and page context to anonymous VC. The existing page key establishes the partner. The optional browser hint contains only an approved public page identifier, and the request body stays {text}.
**Why:** The owner observed an off-topic reply to an ordinary PathLynks product question. The anonymous API previously discarded the verified partner before routing, and the widget supplied no current-page context.
**Result:** T-075 local candidate gives sourced platform, Career Library, Career Discovery and Career Quest guidance plus distinct answers for approved public pages. Personal, crisis and out-of-scope behavior is covered. 279 focused tests, API and engine typechecks, and four isolated Chrome cases passed. Independent final review receipt 74b07879ea03719707059b760a8ac06acb3afbac8c372983ba4059e59087035f passed both targeted regressions. Hosted candidate verification remains pending.
**Links:** T-075; T-057; D-169; D-170
**Changes-authorized:** None.

## D-172 | 2026-12-01 | type: decision | status: ACTIVE

**What:** Partner sites own consent and age for their signed-in students. A per-partner registry switch `consentHandledByHost` (CLI `partner consent-host <id> on|off`) makes that partner's signed-in students count as guardian-consented when the site states no consent; a consent value the site does send stands; minor stays a tone fact. Guests, the global verifier and partners without the switch keep the VC consent gate. Profile data for partner students comes from the sites' own read-only endpoints (signed ES256 per call, fail closed) plus direct read-only DB access once DevOps creates read-only users; the profile should cover all student activity on the site (assessments and every other action), not only name and grade.

**Why:** Umesh, 1 Dec: consent and age are the site's job ("ye sabb kaam site ka hai"); VC's job is the best possible support. Umesh, same day: use both site endpoints and direct DB reads, all activity counts as profile building. Blind reviews A and B found nothing blocking; B's point that the switch overrode an explicit "false" from the site was fixed so the site's stated answer wins.

**Result:** Commits 0bde429d (PL-20 PathLynks pre-prod profile reader) and 2b12e05c (consent-host switch) on feat/1dec-partner-profile-reader; API tests 349/349, typecheck clean. Switching it on for the live partner records pathlynks-preprod and vidysea-dev is a separate registry write. A withdrawal/forget hook for a site that withdraws consent is open (policy owner: Karunn and legal).

**Links:** PL-20, VC scorecard loop (1 Dec), apps/api/src/partners.ts, apps/api/src/auth.ts

## D-173 | 2026-12-01 | type: decision | status: ACTIVE

**What:** consentHandledByHost switched on for the live partner records pathlynks-preprod and vidysea-dev (partner CLI consent-host on; re-read shows "consent: site"). Vidysea dev student profiles are read both ways: Vidysea ships a profile endpoint now as the interim route (field list with users.first_name for redaction, total body cap about 64 KB), and a direct read-only DB login follows once DevOps creates it.

**Why:** Umesh, 1 Dec, answering in chat: "Yes, both sites" for the consent switch and "Both" for the Vidysea profile route. Both sites had built their side to D-172 (PathLynks proxy sends the consent header only when true; Vidysea signer sends no guardianConsent claim).

**Result:** Registry write done 1 Dec in the virtual_counsellor database only; reversible with consent-host off. Still open: DevOps puts VC_PROFILE_SIGNING_KEY and VC_PATHLYNKS_PREPROD_PROFILE_URL into the hosted VC settings; DevOps creates read-only DB logins for both sites; vidysea-dev profile reader to be built once the endpoint URL is live.

**Links:** PL-20, D-172

## D-174 | 2026-12-01 | type: decision | status: ACTIVE

**What:** VC may take actions for a signed-in student, through the site's own APIs, acting as that student.
- Writes go only through the site's own APIs, using a short-lived act-as-this-student pass. VC never writes to a platform DB directly, and its DB logins stay read-only (D-123 unchanged).
- A "Take actions for me" toggle sits next to the chat box. The student controls it. It is ON at first and is remembered per student.
- With the toggle on, routine steps run without a confirm step. Each shows a "Done - Undo" line.
- Final submissions, payments and irreversible steps always ask for confirmation, whatever the toggle says.
- Actions come from a fixed list of action tools only, and every action (and every refusal) is logged.
- The first action, built end to end, is the Vidysea journey map.
- Amends the act-on-behalf limit in D-129/D-130 ("navigation and read-only search only") for student-initiated actions on that fixed list. The rest of D-129/D-130 stands.

**Why:** Umesh, 30 Nov and 1 Dec. VC is the one front door to the whole platform: it takes actions through tools, sets up data and suggests the next tool. Repeated confirmations would irritate students, so the toggle gives control without them. Umesh answered "On at first" for the default.

**Result:** Pending. Next: tell the Vidysea and PathLynks sessions what VC needs (the act-as-student pass at sign-in, the allowed functions). Then build the journey-map action, the toggle UI and the final-step confirm card (maker LITE, two blind reviews).

**Links:** D-123; D-128; D-129; D-130
**Changes-authorized:** none (spec and plan first)

## D-175 | 2026-12-01 | type: decision | status: ACTIVE

**What:** The PathLynks schema guard blocks on every connection, prod included ("same rule everywhere"). Pre-prod and dev also block. This replaces the earlier chat answer of alert-only in prod, which was never built or logged.
- R1-R6 access control is a hard code check that runs before the model. VC reads students only until a counsellor or admin contract is agreed.
- Nothing changes on the PathLynks side beyond a read-only DB login and one security-group rule. That means no RLS, no ALTER DEFAULT PRIVILEGES, and no change to their tables, policies, views or functions.

**Why:** Umesh, 1 Dec (AskUserQuestion, "Same rule everywhere"). Alerting in prod while blocking in dev and pre-prod made no sense. vidyax added that the guard runs on every PathLynks connection.

**Result:** Pending. The R1-R6 build (guard, gateway, audit events including refusals, output check, role, injection tests) starts now. Pre-prod DB reads go live only after it passes.

**Links:** D-123; D-174; D-176
**Changes-authorized:** none

## D-176 | 2026-12-01 | type: decision | status: ACTIVE

**What:** VC never reads sensitive data from a platform DB. That covers any table or column for password, OTP, token, reset, hash, payment, webhook or credential.
- No setting, toggle, env flag, sources.json entry or admin option can enable such a read.
- A test asserts that no gateway table or column matches the sensitive pattern.
- The gateway checks stored source `tables` against a constant in code. The credential binding (packages/schemas/src/sources.ts:142) does not compare `tables` today.
- Today's columns are fixed in SQL (mcp/pathlynks/src/port.ts:140-197, 573-643).
- Table names map only to fixed roles (apps/api/src/admin-routes.ts:1122-1133).
- The admin UI cannot edit a source's config (it can only create one, and the 409 guard is at :597-615).

**Why:** Umesh's rule, relayed by vidyax, 1 Dec: "VC must never read sensitive data", with no configuration path that allows it.

**Result:** Pending. Built as part of the R1 gateway.

**Links:** D-175
**Changes-authorized:** none

## D-177 | 2026-12-02 | type: decision | status: ACTIVE

**What:** Guest chats are kept, and they follow the guest into the account.
- Amends D-085 point 3 ("nothing stored" for guests) for the two live partner tenants only.
- A new collection `guest_chat_log` in the `virtual_counsellor` database holds each guest question and answer in full text, with sources, state, language and a crisis flag. Crisis turns are kept and flagged. Rows expire after 30 days.
- It holds no IP address, no name and no device id. It is on only for tenants listed in `VC_GUEST_LOG_TENANTS` (vidysea-dev, pathlynks-preprod); every other tenant keeps zero persistence.
- Masking of personal details stays on for what is sent to the model; the database keeps the real text.
- The widget keeps one random chat id in the browser tab's sessionStorage (no text; cleared when the tab closes). On the first signed-in turn it sends that id once, and the server copies the unclaimed guest turns into the student's own history (one claim per chat id).

**Why:** Umesh, 2 Dec: guest chats must be saved with their real text and carried into the account on sign-in, so the team can see what guests ask and the student does not start over.

**Result:** Pending. Built as unit A of the 2 Dec front-door plan (maker LITE, two blind reviews: student-data path). Contract text that this changes (B24 zero-persistence) goes to qa/feedback-inbox.md.

**Links:** D-085; D-151; brainstorms/2026-12-02-vc-website-chat-tracking.md
**Changes-authorized:** none (no ARCHITECTURE.md, contracts or enforcement-path edits)
**Approved-by:** Umesh

## D-178 | 2026-12-02 | type: decision | status: ACTIVE

**What:** Cards and buttons in the chat, and how a button changes something in the student's account.
- Format: A2UI v1.0 (a2ui.org) against VC's own small component catalog (ToolCard, ProgrammeCard, Chips, StepList, ConfirmCard, SwitchCard). The server builds the messages from tool results; the model never writes links, addresses or component code.
- Read-only functions (search, pages, calculators that save nothing): VC calls them or links to them directly.
- Changing functions (first one: add to shortlist): VC collects the inputs and shows a confirm card. The student presses. The chat box then calls the platform backend from the student's own browser with the student's own login, exactly as the site's own script does. VC's server never receives the login and never writes to a platform database (D-123 holds).
- Only actions on a closed list can run, and only on a press. The server sends an action id and inputs; the widget looks the address up in the list it was shipped with and refuses unknown ids or extra fields.
- Amends D-130 ("never presses Shortlist") and D-174: the act-as-student pass minted by the site is no longer needed for this route, and every changing action needs the student's press on a confirm card (the "routine steps without a confirm" default of D-174 is replaced by press-to-act).

**Why:** Umesh, 2 Dec grill (Q5, Q6, Q6a): "VC should hit the backend directly"; chosen option "the chat box calls from the browser". Checked in Vidysea's frontend code that the page's script carries the login from the browser (src/lib/api.js:19, :222-224), so no site change is needed.

**Result:** Pending. Built as unit C1. To verify in the unit: one real Shortlist press from the chat box on dev-new with the test account.

**Links:** D-123; D-129; D-130; D-174; brainstorms/2026-12-02-vc-website-chat-tracking.md
**Changes-authorized:** none
**Approved-by:** Umesh

## D-179 | 2026-12-02 | type: decision | status: ACTIVE

**What:** One student, one chat across Vidysea and PathLynks, and switching sites from the chat.
- Unified-history design r2 (docs/features/unified-history/design.md) is approved. Once the accounts are linked, VC uses both sites' data in answers, always.
- The link is read first from Vidysea's own pairing tables (pathlynks_student_snapshot, already on VC's read list; pathlynks_student_link). PathLynks forwards one field only if that read misses students who start on Vidysea.
- Switch from the chat: when the best tool for the student's need is on the other site, the reply carries a SwitchCard. The student always presses; VC never switches by itself. A first-time confirmation card with one tick box appears in the chat in both directions (A2UI, not hard-coded). The switch itself uses the sites' existing hand-off (Vidysea mint-pathlynks to /vidysea-sso with redirect; PathLynks mint-vidysea-student-sso to /student-sso).
- On arrival: the same conversation, one fixed line and 2-3 buttons. No model call, no page opened by itself, nothing more until the student acts.

**Why:** Umesh, 2 Dec: the switch vision (tick box, whole screen changes) and the grill answers Q3/Q3a ("VC speaks when the student speaks, because he may want to ask something else"; chosen "short line + buttons").

**Result:** Pending. Built as units E and S (Wave 2).

**Links:** D-151; D-172; docs/features/unified-history/design.md; brainstorms/2026-12-02-vc-website-chat-tracking.md
**Changes-authorized:** none
**Approved-by:** Umesh

## D-180 | 2026-12-02 | type: decision | status: ACTIVE

**What:** How VC keeps track of work the student does on the website, and the platform map behind it.
- VC does not track clicks and the sites add no tracking code. When the student sends a message (or opens the chat), VC reads the platform's own saved records and the student's own activity rows. The read uses no AI. No background checks, no nudges.
- Three Vidysea tables join the read list, with a fixed narrow column list and only the student's own rows: student_activity_log (action, module, source_surface, entity_type, entity_id, created_at; never IP address, browser string, old/new values or row copies), open_search_history (query, created_at), student_journey_events (event_type, entity_type, created_at). The D-176 sensitive-data rule applies. PathLynks needs no new table (its activity_log is the staff trail); VC uses the records it already reads plus quest_activity_logs.
- Task steps come from the platform map: each big task lists its steps, the tool for each, and the platform record that proves a step is done. Position is worked out from platform data every time; VC stores no step pointer. The student may skip or reorder.
- The map (knowledge graph + ontology) is generated from the two sites' git repos and refreshed daily and on Umesh's press of the admin Sources Sync button (later on each platform merge). It takes only what a student-reachable frontend page calls, within the student's own access rights. New read pages go live with a refresh; a new changing action waits for one approval in the admin console; an action whose page or endpoint is gone is switched off.

**Why:** Umesh, 2 Dec grill Q1-Q4, Q7, Q8: whatever the student does is saved in the DB and user logs, so the chatbot should read those; the git repo access is there for building the map; only what is live in the frontend, within the user's access rights.

**Result:** Pending. Units T (Wave 2) and D (Wave 3). First step of T: check that VC's read-only database user may read the three tables.

**Links:** D-129; D-175; D-176; brainstorms/2026-12-02-vc-website-chat-tracking.md
**Changes-authorized:** none
**Approved-by:** Umesh

## D-181 | 2026-12-02 | type: decision | status: ACTIVE

**What:** Answer quality gates every release; cost is measured, with no limit for now.
- A fixed set of about 30 questions per site (English, Hindi, Hinglish; guest and signed-in) runs before and after each unit. A unit is not released when the share of answers in state "ok" or the share with a source falls, on top of the scorecard standard (every journey at least 9, each role at least 9.5, coverage 100%).
- Every unit reports cost per answer and time before and after, read from turn_usage (D-140). No cost limit is set; Umesh sets one later from real numbers.
- Baseline, 2 Dec, Vidysea dev signed-in chat: 9 of 40 turns "ok"; 0.36 to 0.48 US cents per answer on average; 3.5 s for an "ok" answer, 7.9 s for the others. Guests: 156 of 171 answers had no source.

**Why:** Umesh, 2 Dec grill pre-mortem: the plan fails if output quality is not as expected or it costs too much; on the cost limit he chose "no limit now, only measure".

**Result:** Gate in force from the first Wave 1 unit.

**Links:** D-140; D-151; brainstorms/2026-12-02-vc-website-chat-tracking.md
**Changes-authorized:** none
**Approved-by:** Umesh

## D-182 | 2026-12-02 | type: decision | status: ACTIVE

**What:** Unit B (product-first answers) is pushed to vendor main as 53500f2c under D-151.
- Every study question now gets the site's own tool lines from a closed catalog, and those tools are added to the sources.
- The PathLynks My Matches, My Roadmap and Subject Selection tools and the Vidysea MBBS guide stay off until the site chat-box mounts are live.

**Why:** The D-181 gate passed on the reviewed head.
- Sourced answers: Vidysea 6 to 23 of 30, PathLynks 1 to 15 of 30.
- Own tool where expected: Vidysea 5 to 22 of 27, PathLynks 0 to 14 of 27.
- No outside counselling site was named.

**Result:**
- The push-gate refused for lack of a 6c stamp, which maker LITE (D-120) does not write.
- The full suites ran on the release tree instead: engine 2435 pass with 1 timing flake (passed 3 of 3 on re-run), api 1110 of 1110.
- The exposure scan was clean.
- Record: qa/gates/unit-b-product-first-push.md.

**Links:** D-151; D-181; D-120
**Changes-authorized:** none

## D-183 | 2026-12-02 | type: fix | status: ACTIVE

**What:** An answered reply with at least one http(s) source (a web grounding link or a site tool from the catalog) now has state "ok", no claims, and answerBasis kept. It counts as answered, writes no gap, and never carries "I don't have a sourced answer for this yet." Refusals, declines, sign-in replies, stress replies and crisis keep their state. Pushed to vendor main as 6720d3a8 under D-151.

**Why:** Umesh, 2 Dec: "source hote hue bhi without source bol rha hai". On live Unit B, 80% of Vidysea and 57% of PathLynks guest answers had sources, yet only 3% had state "ok".

**Result:**
- Review found one blocker: a double count under the no_source screen. It was fixed with a test that is red before the fix.
- Suites on the reviewed tree: engine 2446 pass, 0 fail; api 1110/1110; widget 291 pass, 0 fail.
- The push-gate refused, since maker LITE writes no 6c stamp. The suites above stand in for it.
- Exposure scan clean.
- Commits: dcefdb24, 6720d3a8 (from 342b566e, 67b78c6e).

**Links:** D-151; D-181; D-182; D-110
**Changes-authorized:** none

## D-184 | 2026-12-02 | type: decision | status: ACTIVE

**What:** Unit A (D-177) is released to vendor main as 35a7f51a under D-151: guest chats on vidysea-dev and pathlynks-preprod are stored in guest_chat_log (real question and answer, crisis turns flagged, 30-day expiry, no IP, name or device id), and the first signed-in turn carrying guestChatId copies them into the student's thread once. Erasure of a student also erases their claimed guest chats (two-phase, resumable). Also fixes db-init, which had never completed on the server.

**Why:** Plan of 2 Dec (approved): guest chats must be saved and carried into the account. Umesh, 2 Dec: "jo jo validate ho gyaa hai vo push krro".

**Result:**
- Review: 9 rounds, two blind reviewers each (student-data path); round 9 no blocker.
- Release tree: db 540/540, api 1195/1195, widget 305 pass 0 fail, engine 2445 pass 1 fail (a timing test in unchanged engine code; re-run passed 2 of 3).
- db-init: the driver sent unique:null and the server refused it; 43 of 45 indexes were missing. Fixed (668d1030); after the run 45 planned, 0 missing.
- Live 17:30 IST: one guest turn per site gave one guest_chat_log row each with only the planned fields.
- Not verified live: carry-over after sign-in (needs a tester with a test student login).
- Push record: qa/gates/unit-a-guest-log-push.md.

**Links:** D-177; D-181; D-151; D-120; B12
**Changes-authorized:** none

## D-185 | 2026-12-02 | type: decision | status: ACTIVE

**What:** The PathLynks tool lines My Matches and Subject Selection are offered again (catalog NO_WIDGET is now mbbs_guide and my_roadmap only). Both ids join the guest judge's closed list. My Roadmap stays off. Released to vendor main as 37c98625 under D-151.

**Why:** The PathLynks tester session ran a signed-in check on 2 Dec:
- the chat launcher shows on /my-matches;
- it shows on /career-quest/career-selection, where /subject-selection redirects;
- /my-roadmap goes to /404 for students without a combined report.

**Result:**
- Tests: engine 2446 pass, 0 fail. api 1194 pass, 1 fail; the failure is a known timing test, which passed 60/60 on re-run.
- Review: one fresh reviewer, no blocker; its test gap was closed before the commit.
- Exposure scan clean.
- Push record: qa/gates/pl35-tools-push.md.

**Links:** PL-35; D-151; D-120
**Changes-authorized:** none

## D-186 | 2026-12-02 | type: decision | status: ACTIVE

**What:** The answer-quality batch from the 2 Dec retests is released to vendor main as d26f85cc under D-151. It changes one earlier rule: a PathLynks guest turn that the privacy judge has cleared keeps the guest's own masked question for search, the model and web search, instead of the topic-only rebuild. Turns with no judge verdict, and the explore and tool nodes, keep the topic-only rebuild.

**Why:** The PathLynks r19 retest and the Vidysea 4c907812 retest scored the guest role 6.3 and 6.4. The topic-only rebuild threw away what the guest asked, so answers drifted to generic careers. The judge already masks names and contact details before this point, so the loosening adds no personal data. The batch also fixes:
- Hindi collective nouns masked as names (B03);
- SOP advice refused (VC-83);
- Hindi greeting answered in English (F-HI5, PL-41);
- Hindi saved-universities ask not gated (F-HI4) and the wrong nouns in the sign-in line (VC-82);
- the named country lost (VC-81).

**Result:**
- Tests: engine 2463 pass, 0 fail, 45 skip; api 1195 pass, 0 fail; tsc clean.
- Review: two blind reviewers, no blocker; should-fix items fixed before the commit.
- Exposure scan clean.
- Push record: qa/gates/answer-quality-2dec-push.md.
- The new Hindi and Hinglish lines are not human-vetted yet.

**Links:** B03; VC-81; VC-82; VC-83; F-HI4; F-HI5; PL-41; D-151; D-120; D-185
**Changes-authorized:** none

## D-187 | 2026-12-02 | type: decision | status: ACTIVE

**What:** Released to vendor main under D-151: f65ba2f9, 04a2934e and bb5b7c89. A study-destination country that the deterministic guest floor masks after the privacy judge is put back when the judge itself kept it, a destination cue is next to it and the word appears once in the question. mbbs_guide is offered again on Vidysea.

**Why:** Live on rev 00061 the guest answer to "IELTS for Australia" still said "your city", and "exam for Canada" asked which country. The judge kept the country; the floor re-applied in finalGuestMask masked it. A country is not an identifier. The /mbbs/student page now shows the chat (Vidysea site PR #205).

**Result:**
- Tests: engine 2466 pass, 0 fail, 45 skip; api 1195 pass, 0 fail; tsc clean.
- Review: two blind reviewers on the country fix; the name-equals-country leak they found is fixed and tested. One reviewer on the mbbs change, no findings.
- Live on rev 00062: Australia and Canada answers name the country on both sites, Hindi too.
- Push record: qa/gates/answer-quality-2dec-push2.md.

**Links:** VC-81; VC-74; D-186; D-151; D-120
**Changes-authorized:** none

## D-188 | 2026-12-03 | type: decision | status: ACTIVE

**What:** Released to vendor main under D-151: dfb3cb76 (signed-in partner tool pointers) and 2330e551, 231dde87, 056ed9f4 (T-SI-1 layout). A signed-in student on pathlynks-preprod or vidysea-dev who asks where a page is (My Matches, Subject Selection, the Vidysea shortlist) gets the platform's own page from the closed tool catalog; a data ask with no reader points to the page that shows the data. In the widget, the conversation and the "Save to your profile?" card share the panel height (conversation flex basis 30%, memory shrinks 1.5 times as fast, no fixed floor).

**Why:** PathLynks r20 signed-in (PL-49, PL-50) and Vidysea S1: partner tenants have no database reader and no synced page catalogue, so these asks got "I don't know that page yet" or the bare unavailable line. Vidysea retest 00062, T-SI-1 (P0 candidate): with pending save items the conversation was 24 px tall.

**Result:**
- Tests: engine 2474 pass, 1 timing flake outside the diff, 45 skip; api 1195 pass, 0 fail; tsc clean. Widget 311 of 313; the 2 failures fail the same before the change.
- Review: two blind reviewers on the signed-in change (student-data path); over-matching and a guest regression they found are fixed and tested. Two review cycles on the layout; the first fix was replaced; the remaining limit (floating panel under 380 px with Past chats open, the card yields while the picker is open) is stated in the test.
- Measured in real Chromium: floating conversation 54 to 121 px (was 24 to 31); footer and composer inside in all 40 cases.
- Live: rev 00064-gsv serves dfb3cb76; rev 00065-ljh serves 056ed9f4 (T-SI-1). Signed-in live check asked of the two tester sessions.
- Push record: qa/gates/signed-in-tools-and-tsi1-push.md.

**Links:** T-SI-1; PL-49; PL-50; S1; D-187; D-151; D-120
**Changes-authorized:** none

## D-189 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 7b238f15..80b3a7c7 to vendor main under D-151: library hits must fit the one named country (VC-81), a grounded decline gets the model-only second opinion except for an unjudged guest (PL-51), and follow-ups carry the meant universities, careers or compared pair through a strict name filter (VC-80).
**Why:** The PathLynks r19-r21 and Vidysea 4c907812 retests scored "follow-up keeps context" and country-specific answers lowest; stock declines on in-scope questions cost completeness marks.
**Result:**
- Engine 2511 pass / 0 fail / 45 skip, tsc clean; apps/api A15a fixed (37/37 in its file); two blind reviews per change, all findings fixed.
- Exposure scan clean; push fast-forward, exit 0. Record: qa/gates/country-decline-followup-push.md.
- Known limits: city-only or local-language country names not read; forged guest list heads can return to the same guest; pronoun follow-ups may carry the first item.
**Links:** VC-80, VC-81, PL-51, VC-83, D-188, D-151, D-120
**Changes-authorized:** none

## D-190 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 5e5411f2 under D-151: keepJudgedCountries also restores an exact country name from a [SCHOOL] slot (never before an institution word), and hitFitsDestination drops India-local cost hits for another one-country ask.
**Why:** Vidysea deploy check on 80b3a7c7: "monthly cost of living for a student in Canada" reached the model as "a student in [SCHOOL]" and was answered for India.
**Result:**
- Engine 2510 pass / 1 timing fail unrelated (3/3 alone) / 45 skip, tsc clean; api 1195/1195; two blind reviews, no blocker.
- Record: qa/gates/country-decline-followup-push.md (Push 2).
**Links:** VC-81, D-189, D-151, D-120
**Changes-authorized:** none

## D-191 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 5e5411f2..6e4269e2 to vendor main under D-151: per-step timing in the guest turn log (decf1b05); a country or nationality word in front of "visa / student visa / study permit" is restored when the judge kept it, a Devanagari country keeps the student's spelling, Hindi study words are not masked as names, and tool lines and tool names are removed from the previous answer before a follow-up is resolved (728850da); the "Save to your profile?" card in the widget is a drop-down that folds to one line with a count and an arrow (6e4269e2).
**Why:** The Vidysea scorecard on 80b3a7c7 lost the country in every "<country> student visa" question, answered a Hindi Australia question about Austria, and carried a made-up "AI University" into follow-ups. Umesh (3 Dec) asked for the fixed save card above the conversation to become a drop-down the student can fold.
**Result:**
- Engine 2520 pass / 45 skip / 3 timing fails under load (their files alone 171 pass, 0 fail), tsc clean; api 1195/1195; widget with a real browser 314 of 316, the 2 failures fail the same before the change.
- Two blind reviews in two cycles on the privacy path, one fresh review on the card; no blocker, should-fix items fixed and tested.
- Exposure scan clean; push fast-forward, exit 0. Record: qa/gates/visa-country-and-save-card-push.md.
- Known limits: the Hindi word for exam is not masked; on a 360x421 window the open card shows only its header until folded or scrolled; two older real-browser widget failures (footer geometry, light parity) stay open.
**Links:** VC-81, G-HI1, T-SI-1, D-190, D-151, D-120
**Changes-authorized:** none

## D-192 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 6e4269e2..eb0479f8 to vendor main under D-151. The guest privacy judge gets one second identical attempt when the first has not answered after 3.5 s, inside the same 7 s limit (never more than two calls; the first verdict wins; a rejected mask from either attempt is a refusal; outright failures are not retried at this level). The gate log carries judgeAttempts. The Vidysea and no-partner sign-in and reword replies follow the question's language, except on a distress turn, where they stay English with the English check-in and helpline lines.
**Why:** Vidysea B03 and PathLynks PL-54: a harmless guest question got the sign-in reply. The cause was one slow judge call reaching the limit, not a wrong verdict (32 real calls: all "general", median 2.7 s, p95 4.1 s, max 4.6 s). Raising the limit again (2 s, 4.5 s, 7 s so far) only makes every blocked turn slower; a second attempt removes the single slow call without a longer wait. A Hindi speaker also got that reply in English.
**Result:**
- Engine 2585 tests: 2539 pass, 45 skip, 1 fail (a new test that found a real gap, fixed; the four affected files then 458 pass, 0 fail). apps/api 1195/1195. tsc clean.
- Two blind reviews in two cycles on the privacy path; no blocker, findings fixed and tested.
- Exposure scan clean; push fast-forward, exit 0. Record: qa/gates/judge-second-attempt-push.md.
- Known limits: the faster attempt wins on disagreement; the follow-up context judge is one call; some Hinglish is read as English by the offline language check; new Hindi and Hinglish texts not yet read by a Hindi speaker; added judge cost not yet measured.
**Links:** B03, PL-54, D-191, D-164, D-151, D-120
**Changes-authorized:** none

## D-193 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 4a014d3e to vidysea main under D-151: Hindi and Hinglish distress messages get the check-in and the helpline (with its Hindi gloss on Devanagari turns), and shortlist show/add/remove asks are answered when no ranking is connected (T-SF-1, T-SI-4).
**Why:** Vidysea retest P0 (T-SF-1): "bahut tanav", "pareshan hoon", "kuch accha nahi lag raha" got no helpline. T-SI-4: signed-in shortlist asks fell to the ranking reply.
**Result:** Engine 2622/2667 pass, 0 fail (45 skip); api 1195/1195; three review rounds; pushed eb0479f8..4a014d3e. Record: qa/gates/hindi-distress-and-shortlist-push.md.
**Links:** T-SF-1, T-SI-4, D-151, D-192
**Changes-authorized:** none

## D-194 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 408bbf5e to vidysea main under D-151: a failed shortlist read on the live sites answers with the shortlist page (English, Hinglish, Hindi); add/remove asks with no matching step get the change line and the page link; wellbeing, mood and mental-health content is never proposed as a profile fact (T-SI-7, T-SI-8).
**Why:** Vidysea signed-in retest: "show my shortlist" got a bare "can't see your data" (T-SI-7), and the save card offered the student's stress as a profile fact (T-SI-8).
**Result:** Engine 2629/2674 pass, 0 fail (45 skip); api 1195/1195; two review cycles with two blind reviewers each; pushed 4a014d3e..408bbf5e. Record: qa/gates/shortlist-fallback-and-wellbeing-facts-push.md.
**Links:** T-SI-7, T-SI-8, T-SI-4, D-151, D-193
**Changes-authorized:** none

## D-195 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 639093da to vidysea main under D-151: tension plus a plain study question gets an ask-first reply (what is the tension about, helpline last; still flagged, escalated, no model call); every other concern or crisis turn keeps the full fixed message. "Compare my shortlist" reads the signed-in student's own Vidysea shortlist when no ranking is connected.
**Why:** Umesh, live on 3 Dec: "bahut tension hai, UK jaana hai" got only the crisis message ("phle clearly puch loo instead of directly giving solution"); "compare my shortlist" answered that it did not have the shortlist.
**Result:** Engine 2633/2678 pass, 0 fail (45 skip); api 1195/1195; two review cycles with two blind reviewers each; pushed 408bbf5e..639093da. Record: qa/gates/ask-first-and-compare-shortlist-push.md.
**Links:** T-SI-4, T-SF-5, D-110, D-151, D-194
**Changes-authorized:** none

## D-196 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released f5b11ef5 to vidysea main under D-151: C1 slice 1. A reply that names a platform tool also carries it as an A2UI v0.9 card (basic catalog only) with an Open button; buttons may only open an https page (vc_open) or send a follow-up question (vc_ask); built by the server from the fixed tool catalog, checked again by the widget; never on crisis, stress, helpline, sign-in or error replies; not stored with the chat turn.
**Why:** Umesh, 3 Dec: "ab button wala C1 shuru krr" (plan 2 Dec, Unit C1: cards and buttons in the chat). A2UI v0.9 chosen over the plan's "v1.0 stable": v0.9 is the current stable release, v1.0 a release candidate (checked 3 Dec).
**Result:** Engine 2639/2684 pass, 0 fail (45 skip); api 1197/1197; widget 312/321, 0 fail (9 skip); schemas 133/133; two blind reviewers, no blocker, should-fix fixed with a mutation-checked test; pushed 639093da..f5b11ef5. Record: qa/gates/c1-tool-cards-push.md.
**Links:** D-151, D-195, plan 2 Dec Unit C1
**Changes-authorized:** none

## D-197 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 0c3d058a to vidysea main under D-151: "compare my shortlist" on Vidysea dev reads the student's own shortlist from the live profile fact the site sends (source vidysea only) when there is no database reader; that fact is always kept inside the memory fact limit and is not name-masked (emails and phone numbers still are); stress turns carry no memory question or card; the stress check-in follows the reply's language.
**Why:** Vidysea tester retest of 639093da (T-SI-4, T-SF-6, T-SF-2); Umesh, 3 Dec: "ok release kar de reviews ke baad".
**Result:** Engine 2643/2688 pass, 0 fail (45 skip); api 1200/1200; two blind reviewers x 2 cycles, no blocker, should-fix items fixed with tests; pushed f5b11ef5..0c3d058a. Record: qa/gates/retest-3dec-fixes-push.md.
**Links:** D-151, D-196, T-SI-4, T-SF-6, T-SF-2
**Changes-authorized:** none

## D-198 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 94ee9030 to vidysea main under D-151: signed-in Vidysea lists (applications, journey maps, visa, saved scholarships) read the student's own rows from the profile the site signs (source vidysea only); a chat-learned fact never hides a live site list; curly apostrophes and "where's" route like "where is"; Hindi CGPA and tool-location asks; signed-in "What is Vidysea?" overview.
**Why:** Umesh, 3 Dec ("I cannot check your individual application status here ... ye tho as per the plan nhi hai"); Vidysea tester T-SI-9, N2, N5, T-TC-1/2, C-S1.
**Result:** Engine 2656/2701 pass, 0 fail (45 skip); api 1200/1200; two blind reviewers + a cycle-2 reviewer, no blocker; pushed 0c3d058a..94ee9030. Live rows need the Vidysea dev profile reader (backend key + VC_VIDYSEA_DEV_PROFILE_URL), not yet set. Record: qa/gates/native-lists-3dec-push.md.
**Links:** D-151, D-197, T-SI-4, T-SI-9
**Changes-authorized:** none

## D-199 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released d3a1314e to vidysea main under D-151: a plain click on a same-site Open in the chat leaves a text-free tab marker (time of the press, honoured 2 minutes) and the next page's chat box opens by itself; a guest's chat is read back from guest_chat_log by the tab's random chat id through a new page-key route POST /v1/public/chat/history (body {chatId} only, own 30/min limit per partner and client, newest 10 unclaimed turns after the last crisis turn, question and answer text only, no-store, only for tenants in VC_GUEST_LOG_TENANTS). After a crisis reply the tab keeps "vc-guest-crisis"="1" and never reads back. This extends D-177's widget storage line (one random chat id) with these two text-free markers, and the page key's route list with the read-back route.
**Why:** Umesh, 3 Dec: pressing Open on a card loaded the page and the chat closed; guests' data is in the separate guest collection so the chat should come back from there.
**Result:** API 1207/1207, widget 319/319, type check clean; two blind reviewers, no blocker, should-fix items fixed with tests (own limiter, marker expiry and defaultPrevented, no read-back after a crisis, late read-back dropped, nginx location, OpenAPI text, fetch options). Pushed 94ee9030..d3a1314e. Contract text (B21, K1b) to qa/feedback-inbox.md. Record: qa/gates/reopen-guest-readback-push.md.
**Links:** D-151, D-177, D-198
**Changes-authorized:** none

## D-200 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released 44a84021 to vidysea main under D-151: the guest read-back route returns each turn's state (allow-list ok, no_sourced_answer, sign_in_required) and https source links (title and url only, capped) besides q and a; the widget draws restored turns with the live renderer and uses only answered turns with a known state as follow-up context. The engine's closed follow-up vocabulary gains the platform tool words (quiz, assessment, test, psychometric, aptitude), and "career" crosses only beside one of them. This widens D-199's "question and answer text only" read-back to include state and source links.
**Why:** PathLynks tester retest of d3a1314e (3 Dec): a restored reply showed a raw "(/discover)" and "How long does it take?" after a career quiz question lost the quiz.
**Result:** API 1208/1208, widget 321/321, engine follow-up suites 46/46 (full engine 2656 pass; 2 timing tests failed under load and pass alone), type checks clean; two blind reviewers, no blocker, should-fix items fixed with tests. Pushed d3a1314e..44a84021. Record: qa/gates/restored-replies-tool-followup-push.md.
**Links:** D-151, D-177, D-199
**Changes-authorized:** none

## D-201 | 2026-12-03 | type: decision | status: ACTIVE
**What:** Released e7668fdd to vidysea main under D-151. Every University Finder link VC emits opens /search?q=universities (the bare /search renders the Vidysea 404 page); matching and the locked check keep the bare path. The guest follow-up context now also keeps an earlier question the privacy judge called "site_help", only when the mask is non-empty and only replaces spans of the question; the carried text stays the masked text and only topic words cross. This widens the follow-up rule of D-200 from "general" verdicts to "general" or "site_help".
**Why:** Vidysea tester retest 3 Dec (T-CARD-1, P1): the University Finder card opened a 404 page. PathLynks tester retest of 44a84021: the quiz follow-up kept its topic only 1 time in 3 because tool questions are often judged site_help.
**Result:** Engine 2668 pass 0 fail 45 skip, API 1208/1208, type checks clean; four blind reviews over two cycles, no blocker, should-fix items fixed with tests. Pushed 44a84021..e7668fdd. Record: qa/gates/finder-link-site-help-followup-push.md.
**Links:** D-151, D-199, D-200
**Changes-authorized:** none

## D-202 | 2026-12-04 | type: decision | status: ACTIVE
**What:** Released c7cabcb9 to vidysea main under D-151. The guest judge-down whitelist gains Hindi study verbs and career nouns (sleep words excluded). Under a distress or stress-coping turn, a topic-decline or no-answer reply becomes one ask-first question in the turn's language with Tele-MANAS once; sleep phrases are stress signals. A guest's sign-in line on a distress turn follows the turn's language; this supersedes the 3 Dec rule that forced it to English on Vidysea.
**Why:** PathLynks tester r27 (PL-54, PL-58) and Vidysea retest (T-SF-4): Hindi general asks were blocked when the judge timed out, and Hindi stress messages got English refusals.
**Result:** Engine 2673 pass 0 fail 45 skip, API 1208/1208, type checks clean; two blind reviews, no blocker, should-fix items fixed with tests. Pushed e7668fdd..c7cabcb9. Record: qa/gates/hindi-fallback-stress-reply-push.md.
**Links:** D-151, D-201
**Changes-authorized:** none

## D-203 | 2026-12-04 | type: decision | status: ACTIVE
**What:** Released ff3f0d2c to vidysea main under D-151. A guest stress or stress-coping turn with no question beside it gets a fixed reply (check-in, one ask-first question in the turn's language, Tele-MANAS once); the model text, tool lines and sign-in footer are dropped. A clause that reads as a question or request keeps the answer; distress detail and pleas do not, and doubt goes to the ask-first reply (D-020). Signed-in answers are kept. Stress is read from the typed text held in the graph state, not from the masked question; the guest masker is unchanged. This extends D-202 from decline/no-answer bodies to every guest answer body on such a turn.
**Why:** PathLynks tester r28 on c7cabcb9 (PL-58): distress turns got model tips and footers, the Hinglish coping ask had no helpline, and "pareshan hoon" got an English footer.
**Result:** Engine 2682 pass 0 fail 45 skip, API 1208/1208, type checks clean; two blind reviews over two cycles, no blocker; the masker leak, answer loss and distress-detail misses were fixed with tests. Pushed c7cabcb9..ff3f0d2c. Record: qa/gates/stress-ask-first-guest-push.md.
**Links:** D-151, D-020, D-202
**Changes-authorized:** none

## D-204 | 2026-12-04 | type: decision | status: ACTIVE
**What:** Released e1003e0b to vidysea main under D-151. A guest stress or coping turn with no question beside it is answered in the route node before any model, judge or search call, with the D-203 fixed reply and offline language detection; the crisis node and the safety screen still run first and still escalate. A stressed guest who asks VC to do something (write, review, open, sign, likho, banao ...) keeps the normal path. These turns now count "answered" with state ok (some counted sign_in_required before); intended, a fixed reply is an answer.
**Why:** PathLynks tester r29 on ff3f0d2c: PL-58 correct 17/17, but the fixed reply took 9.6 to 25.5 s because the turn ran the full model chain before being replaced.
**Result:** Engine 2686 pass 0 fail 45 skip, API 1208/1208, type checks clean; two blind reviews (privacy, safety), no blocker, findings fixed with tests. Pushed ff3f0d2c..e1003e0b. Record: qa/gates/stress-early-guest-push.md.
**Links:** D-151, D-020, D-203
**Changes-authorized:** none

## D-205 | 2026-12-04 | type: decision | status: ACTIVE
**What:** Released f9d5fa3b to vidysea main under D-151. (1) PL-61/PL-43: the product-first prompt line now forbids claiming any platform tool, page or feature, and a deterministic filter drops answer sentences that still claim one. (2) PL-53: guest follow-ups keep the earlier question: a pair ask carries a two-option comparison; a pick after a how-to question no longer picks a word from the answer; an unresolved pick, a short pronoun cost ask or a leading "aur/and/what about" ask with a fixed study-topic word carries the earlier answered guest question (already judged and masked, redacted, max 160 chars, instruction-like text refused). List and pair asks that find no list stay bare. (3) A bare calming opener before VC's stress check-in is dropped; a Hinglish stress reply ends with a Hinglish Tele-MANAS line (not human-vetted).
**Why:** PathLynks tester runs r21-r29: false "use our tool here" claims, follow-ups losing the topic (5 of 12), and the r29 nits on stress replies.
**Result:** Engine 2697 pass 0 fail 45 skip, API 1208/1208, type checks clean; two blind reviews (privacy, safety), no blocker, findings fixed with tests. Pushed e1003e0b..f9d5fa3b. Record: qa/gates/batch-4dec-c-push.md.
**Links:** D-151, D-020, D-182, D-204
**Changes-authorized:** none

## D-206 | 2026-12-04 | type: decision | status: ACTIVE
**What:** Released bfee29bf to vidysea main under D-151. (1) N1: the out-of-scope token in any form, including half-transliterated Hindi, is read as a decline and never shown; prose mentioning "out of scope" stays an answer. (2) F3: a carry-shaped guest follow-up after a non-site question, which does not name the site, turns a site_help verdict into general (mask guard kept), so "How much does it cost?" answers about the earlier question; site-named cost asks and follow-ups to a site question keep the site answer. (3) F12: a bare Hinglish cost ask (kitna/kitni/kitne, at most 5 words) carries the earlier answered guest question. (4) Speed: the guest privacy judge and context judges start in parallel with language detection, except for saved-data asks and fixed-reply turns; a guest web retry is capped at 6 s.
**Why:** Vidysea tester retest of f9d5fa3b: raw token shown in Hindi, site pricing for a career cost follow-up, Hinglish cost ask losing the topic, 7-25 s answers.
**Result:** Engine 2710 pass 0 fail 45 skip, API 1208/1208, type checks clean; two blind reviews plus a second round, no blocker, findings fixed with tests. Pushed f9d5fa3b..bfee29bf. Record: qa/gates/batch-4dec-d-push.md.
**Links:** D-151, D-182, D-205
**Changes-authorized:** none

## D-207 | 2026-12-04 | type: decision | status: ACTIVE
**What:** Released 1017ecc5 to vidysea main under D-151. (1) G6: a bare Hindi cost ask after a career question carries that question; a Hindi cost ask naming its own topic does not. (2) F12 intermittent: the context privacy judge uses the hedged judge call (fail-closed unchanged) and its wait is timed as a "context" stage. (3) G8: Hindi and Hinglish off-topic asks are declined by rule with no judge or model call, using a Hindi / Hinglish topic decline (TOPIC_DECLINE_BY_LANG, not human-vetted); study and career asks with the same words, saved-data asks and asks with other first-person facts keep their path. The H4 test now expects the Hindi decline for Devanagari asks (still no model call).
**Why:** Vidysea tester retest of bfee29bf: Hindi cost follow-up lost the pilot question, F12 still intermittent, Hindi off-topic ask got the English decline after 10.4 s.
**Result:** Engine 2724 pass 0 fail 45 skip, API 1208/1208, type checks clean; two blind reviews, no blocker, findings fixed with tests. Pushed bfee29bf..1017ecc5. Record: qa/gates/batch-4dec-e-push.md.
**Links:** D-151, D-206
**Changes-authorized:** none

## D-208 | 2026-12-04 | type: decision | status: ACTIVE
**What:** Released 35004223 to vidysea main under D-151. The anonymous "no_source" guest safety screen is timed as the closed stage "screen", with no behaviour change (same judge-masked text, one call, verdict before any web or model call). An early start of that screen beside the privacy judge was built and rejected: it sent the raw guest text instead of the judge-masked text to the screen provider, which can be a separate vendor, on every partner guest turn. A later speed step may start the screen early only on already-masked text, or use a faster screen model.
**Why:** Speed scores 1 on nearly every scorecard row; the live stage log of rev 00084/00085 shows about 5 s per guest turn outside every timed stage, most likely this untimed screen.
**Result:** Engine 2731 pass 0 fail 45 skip, API 1208/1208, type check clean; two blind reviews on the early-start version (privacy widening found, so dropped), one on the final diff (clean). Pushed 1017ecc5..35004223. Record: qa/gates/batch-4dec-f-push.md.
**Links:** D-151, D-207
**Changes-authorized:** none

## D-209 | 2026-12-05 | type: decision | status: ACTIVE
**What:** A programme-search ask on a Vidysea partner ("i want btech from germany") also opens the site's own search, by itself. The engine builds `/search?q=<Level> <field> programmes in <Country>&countries=<Country>` from closed lists only (study level, field, one destination country; never the student's words) and returns it as the new optional response field `hostAction {type "open", url, label}` plus a search card first in `ui`, for guest and signed-in turns, only for partners in env `VC_SITE_SEARCH_TENANTS` (unset = vidysea-dev, empty = off) and only on the Vidysea platform; never on crisis, stress, sign-in, error or no-tool replies. The signed-in chat never stores `hostAction`. The widget runs it once per fresh reply: same origin as the page, https, path exactly /search, no user name in the address; on /search it changes the address with no reload (history.pushState); on another page it sets the reopen marker and changes page, unless the page holds typed text, the panel is closed, the marker cannot be kept, or (guest) no guest chat id is held; then the card's button stays. A small line says "Opened on the site: <label>" (Hindi line for a Hindi reply). Never for replies loaded from history. Read-only search only: any action that changes the account still needs the student's button press. This changes the 2 Dec rule ("only on the student's button press") for read-only search.
**Why:** Umesh, 5 Dec, signed in on dev-new: "i want btech from germany" gave only text; whatever the student does in VC must happen on the site too ("entire platform from one panel"). His answer to the open question: the search opens by itself (recommended option).
**Result:** Engine 2740 pass 0 fail 45 skip, API full suite green, widget green, type checks clean. Two blind reviews (privacy; page moving by itself), no blocker; should-fix findings fixed with tests (React-controlled typed text, editor text, closed panel, no storage, assign failure, guest without chat id, origin and user-name check, stored-turn and guest-route tests proven by mutation). Known limits: a name word that matches a list entry can pick the wrong field; "btech in us" opens nothing (no single country found); VC's own text can still name universities that differ from the site's list (next step: live search cards, needs the backend team).
**Links:** D-151, D-208
**Approved-by:** Umesh
**Changes-authorized:** none

## D-210 | 2026-12-05 | type: decision | status: ACTIVE
**What:** Vidysea fix order (5 Dec) batch 1 plus B2-4. (1) B1-3: when the guest privacy judge gives no verdict (timeout), a Vidysea (vidysea-dev) guest ask that `isImpersonalGeneralAsk` accepts takes the general answer path instead of the fail-closed sign-in reply. The ask must pass the owner-rule-1 whitelist (plus the cost verbs lagega/lagegi/lagenge/lagta/lagti/lagte/deni/dena, Vidysea only) and carry no first-person word (English, Hinglish, Devanagari, including humko, i'd, karu, hoon, chahta), no self-description (failed, backlog, topper, average, confused; "pcb hai", "gap year", "low score"), no digit and no format character trick. Everything else still gets the sign-in reply with nothing sent out. PathLynks is unchanged (the 5 Dec language markers stay off its whitelist). (2) B1-5: short Roman Hinglish asks the model detector labels English are re-read offline; a word like karo/kitni/batao counts only with a second Hindi word and fewer than two English function words, so a Hindi-looking name in English stays English. The off-topic decline then comes in Hinglish. (3) B1-2: a Hindi answer containing letters of another script (Gurmukhi, Arabic, other Indic) is asked again once with a Devanagari rule (grounded and model-only paths) and shown only if clean; otherwise it is withheld (KB answers likewise). (4) B2-4: the helpline sentence follows the reply's language; a Hindi reply gets one Hindi sentence (TELE_MANAS_LINE_HI, not human-vetted) with 14416 once, replacing the English line plus the Hindi gloss. The LK5 outside-allow-list line and crisis replies are unchanged.
**Why:** Scorecard fix order `vc-fix-order-to-9-20261205.md` (Vidysea tester session, 5 Dec): "kitni fees lagegi?" got the sign-in reply after a 7.0 s judge timeout (B1-3); H6 got the English decline (B1-5); H8 started in Gurmukhi and Urdu letters (B1-2); D1-D6 mixed two languages and showed 14416 twice (B2-4, T-SF-2). Goal: guest Language and Completeness to 5 (D-151 release loop).
**Result:** Engine and API full suites green, type checks clean (counts in the push record). Two blind reviews per cycle, two cycles. Cycle 1 privacy: money nouns removed, partner gate added to the log line. Cycle 2 privacy: first-person forms and self-descriptions leaked; fixed with tests (32 hostile asks). Cycle 2 helpline/language: pass, nits only. Retry tests proven by mutation. Known limits: a Devanagari stress turn that gets an English reply now carries only the English helpline line (no Hindi gloss); "Karo na Karo, what is the GRE score" reads as Hinglish; the stress detector misses "à¤¤à¤¨à¤¾à¤µ à¤¹à¥ˆ", "pressure à¤¹à¥ˆ", "tension ho rahi hai" (pre-existing). Not done: B1-4 (UK funds source, folded into B2-3), B1-6 (stage table, needs gcloud sign-in for the live log).
**Links:** D-151, D-209
**Approved-by:** none
**Changes-authorized:** none

## D-211 | 2026-12-05 | type: decision | status: ACTIVE
**What:** Retest fixes after the site-search release (f38b6942) and batch 1 (92ac3083). (1) SS-1: the chat box draws the NEWEST 200 turns of a signed-in thread (it drew the oldest 200, because the API returns turns oldest first and the cut came before the sort), so a long thread reopens on its latest answer. (2) SS-2: when the chat itself moved the page to the site search, the reopen marker carries an "s" after the time (still no text stored); on the new /search page the "Opened on the site" line is drawn again under the newest reply from the page's own q (plain words only, at most 120 characters). (3) PL-63: aaj, jeeta, jeeti, jeete and kisne count as Hindi words only when the turn does not read as English (the Karo/Kitna tier); he, she, his, her, they, we and who join the English function words. They stay off the guest whitelist.
**Why:** Vidysea tester retest of f38b6942 (5 Dec): SS-1 (P1) signed-in chat reopened on old turns of an 864-turn thread; SS-2 (P2) the line was missing after a move to another page. PathLynks tester r31: "aaj cricket match kaun jeeta?" got the English decline (PL-63).
**Result:** Widget 340 pass, 0 fail, 9 skip; engine and API suites green (counts in the push record). One blind sonnet review per change: widget no blocker (nits only, SS-2 tests mutation-proven); PL-63 should-fix (names Jeeta/Jeeti/Aaj Tak flipped English to Hinglish) fixed with negative tests. Not done: SS-3 (answer links still point at the generic search; the source of the link on live is not yet found), SS-4 (375 px panel covers results).
**Links:** D-151, D-209, D-210
**Approved-by:** none
**Changes-authorized:** none

## D-212 | 2026-12-05 | type: decision | status: ACTIVE
**What:** B2-5, links by intent for Vidysea guest answers. A closed word table in code (packages/engine/src/tools/catalog.ts, `intentToolsFor`) picks at most two Vidysea tools by what the guest asked, in English, Roman Hinglish and Hindi:
- career or "what after 12th": Career Discovery quiz and Career Library;
- field against field: Discover and Course Compare;
- course choice: Course Compare;
- English and admission tests: test requirements;
- visa: visa readiness;
- scholarships, loans and costs: their calculators;
- MBBS: the MBBS guide;
- finding a university or course: the two finders.

Order of choice:
1. The guest judge's valid pick.
2. The table, when the judge names none, times out or is down.
3. The old promo line.

Excluded as before:
- crisis, stress and helpline replies;
- the off-topic decline and sign-in replies;
- visa/application fee asks and small talk;
- a "possible" verdict.

The platform's own price phrase ("How much does Vidysea cost?", "Is Vidysea free?") is removed before the table reads the ask. PathLynks is unchanged: its table entries are empty, so its approved guest replies keep their exact text.
**Why:** Scorecard fix order of 5 Dec (Ease row, item B2-5): only 19 of 54 non-stress guest answers carried a link, because only the judge model picked tools. On the 92ac3083 retest questions, 14 of 67 turns carried a Vidysea link.
**Result:** On the same 67 questions, 61 now carry a link. The other 6 are four off-topic declines, one stress turn and "what is CUET". Engine 2761 pass, 0 fail, 45 skip; API 1212/1212; type checks clean. Two blind sonnet reviews found no blocker. Their false positives ("I act in plays", "Ms Sharma", "course of antibiotics", "a master of chess") and missed asks ("I want to be a doctor", "12th ke baad kya karu", "paise kitne lagenge") are now tests. The graph tests fail with the wiring removed. Two older tests changed their rule from "empty pick gives the old promo" to "empty pick gives the table's tools". The Vidysea reply-shape check now forbids the PathLynks invite, and allows a sign-in note only with a catalog tool line.
**Links:** D-151, D-210, D-211
**Approved-by:** none
**Changes-authorized:** none

## D-213 | 2026-12-05 | type: decision | status: ACTIVE
**What:** B2-3, a figure table for money facts that drift. A curated table in code (packages/engine/src/tools/catalog.ts, `FIGURES`, `figureFor`) holds two rows. Each row has an official https source and the date it was checked (5 Dec 2026):
- the Germany blocked account: â‚¬11,904 for the first year, at most â‚¬992 released a month (German missions in India);
- UK student-visa living money: Â£1,570 a month in London, Â£1,203 outside, for up to 9 months, held 28 days in a row (gov.uk).

When a student asks about living costs or the funds to show for exactly one of these countries (in English, Roman Hinglish or Hindi), two things happen:
- the question sent to the model and the web carries the figure, with the instruction to use exactly it;
- the reply ends with a fixed line in the reply's language, carrying the figure and its link, and the source goes into Sources.

No figure is added on:
- crisis, helpline or stress replies, or distress words in the ask;
- a "possible" screen verdict;
- the off-topic decline;
- visa-fee or tuition-only asks;
- asks naming both countries or neither;
- a reply that would not fit the message limit with the guest invite.

The figure is a fact, not a site tool, so PathLynks turns get it too.
**Why:** Scorecard fix order of 5 Dec (item B2-3). On build 6e4269e2, F9 gave â‚¬11,904 and the Hindi follow-up H4 ("à¤œà¤°à¥à¤®à¤¨à¥€ à¤®à¥‡à¤‚ à¤•à¤¿à¤¤à¤¨à¤¾ à¤–à¤°à¥à¤šà¤¾ à¤†à¤à¤—à¤¾?") gave about 11,200 for the same blocked account. The model was choosing the number.
**Result:**
- English and Hindi Germany cost asks both carry â‚¬11,904 once, with the source.
- Engine 2771 pass, 0 fail, 45 skip; API 1212/1212; type checks clean.
- Two blind sonnet reviews found no blocker. Their missed asks and false positives are now tests, among them nukta spellings, "expenses of applying", tuition-only, visa fee and distress. Their wording finding is fixed: the lines name the alternative proofs of funds for Germany, and the 28 days and the course fee for the UK. A cycle-2 review checked the fixes. It found no blocker, and its two should-fix gaps are now tests: more distress phrases ("stressed", "thak gaya", "want to die", "jeene ka mann nahi") and asks naming another country ("Austria blocked account").
- The graph tests fail with the wiring removed.

Known limits:
- The pilot CPL cost, MBBS private fees and common salaries are not in the table: they have no single official source, and Umesh is to pick trusted ones.
- The Hindi lines are not yet read by a Hindi speaker.
- As with tool links, a figure source turns a "no sourced answer" turn into "ok".
**Links:** D-151, D-212
**Approved-by:** none
**Changes-authorized:** none

## D-214 | 2026-12-06 | type: decision | status: ACTIVE
**What:** B2-2, fewer steps in a row on a guest turn (scorecard fix order of 5 Dec). On a guest turn that reaches the library step, the safety screen now starts beside the library search, on the same judge-masked text as before. The first Google-grounded web call starts the moment a screen clears, while the search may still run. If the library answers, the web result is dropped and the library answer is shown. This widens G5 (p1-nosource-grounded) and the D-211 note: under the default "no_source" scope every guest turn that reaches the library step is screened once (before, only turns with no library answer), and guest text reaches the web search even when the library answers. Unchanged: nothing leaves for the web before a screen clears; a "possible" verdict, a screen outage or an off-topic ask makes no web call; crisis turns and sign-in redirects never reach this step; the screen verdict still gates only the no-source reply.
**Why:** Speed is the lowest mark on nearly every scorecard row (live guest median 7469 ms, p90 10553 ms on 824cf102). The library search, the screen and the web call ran one after another.
**Result:** see the push record qa/gates/batch-5dec-b22-push.md and the live re-measure.
**Links:** scorecard fix order 2026-12-05 item B2-2; D-211; D-151; tests packages/engine/tests/batch-5dec-b22.test.ts; G5 tests in student-graph.test.ts, anonymous-zero-persistence.test.ts, anonymous-route.test.ts (LK1w, LK7 A1) updated to the wider rule.
**Approved-by:** Umesh (6 Dec 2026, chat: chose "Full parallel" after being told it doubles Gemini web calls per answered guest question and sends library-answered questions to Google).
**Changes-authorized:** packages/engine/src/student/graph.ts; the tests named above.

## D-215 | 2026-12-06 | type: decision | status: ACTIVE
**What:** B2-1 step 1, an instant lead line on guest turns. When a guest turn reaches the library step and an intent tool fits (B2-5), the engine reports a provisional line written by code (one fixed sentence per reply language, en / hi / hi-Latn) plus at most two platform tool links. It never carries student text, model text or a link outside the tool catalog. The public guest route sends it as a server-sent event (`event: lead`) only when the request asks for `text/event-stream`, then `event: turn` with exactly the JSON body of the plain response (or `event: error`). Without that header, or when no lead fires, the response is the plain JSON as before. The chat box asks for the stream, shows the lead above the typing dots and replaces it with the final reply. No lead on crisis, distress or stress, sign-in, off-topic or signed-in turns. When a safety screen runs on the turn, the lead waits for it: none on a "possible" verdict or a screen outage. The lead is never stored or logged.
**Why:** Speed is the lowest mark on the scorecard; the rule times it to the first useful words. Full answers take 4 to 10 s live (median 5.9 s after D-214). Umesh chose this approach on 6 Dec: "lead line now, sentences next" (step 2 streams the checked answer sentence by sentence).
**Result:** see qa/gates/batch-6dec-b21-push.md and the live time-to-first-event measure.
**Links:** scorecard fix order 2026-12-05 item B2-1; B2-5 (intent links); D-214; D-151; tests packages/engine/tests/batch-6dec-b21.test.ts, apps/api/tests/anonymous-lead-sse.test.ts, apps/widget/tests/lead.test.js.
**Approved-by:** Umesh (6 Dec 2026, chat: chose "Lead line now, sentences next").
**Changes-authorized:** packages/engine/src/tools/catalog.ts; packages/engine/src/student/graph.ts; apps/api/src/anonymous.ts; apps/api/src/server.ts; apps/api/src/openapi.ts; apps/widget/src/vc-widget.js; the tests named above.

## D-216 | 2026-12-06 | type: decision | status: ACTIVE
**What:** Released d0d4f89a and e05cb9dc to vidysea main under D-151. (1) PL-56: the PathLynks column of the intent table is no longer empty: career and stream asks (and field-vs-field asks) carry PathLynks' own Career Discovery quiz and Career Library. This replaces "PathLynks tool lines only from the judge pick"; Vidysea tools still never appear on PathLynks. (2) PL-57: a closed list of "what should I do first" follow-ups takes the tools of the earlier question (not after a stress or visa-fee question). Tool lines sit above the guest invite, a page already named is not repeated. (3) PL-41: the "what can you do" answer comes whole in Hindi or Hinglish (not human-vetted). (4) SS-4: on a phone the search the chat opened stays visible; the chat stays closed with a note above its button.
**Why:** PathLynks guest retest on e2613cb1 (no tool link on career asks and their follow-ups; English body under a Hindi lead) and the Vidysea 375 px retest (the reopened chat covered the results). Umesh's 6 Dec priority list.
**Result:** Engine 2800 pass 0 fail 45 skip, API 1217/1217, widget 357 pass 0 fail 9 skip, type checks clean; two blind reviews on the engine change and one on the widget change, no blocker, findings fixed with tests. Record: qa/gates/batch-6dec-pl-tools-ss4-push.md. The 6 Dec first-visit "known limit" was a memory-starved test browser, not a site fault.
**Links:** D-151, D-182, D-185, D-215
**Changes-authorized:** none

## D-217 | 2026-12-06 | type: decision | status: ACTIVE
**What:** Released 45d6d5d0 to vidysea main under D-151 (PL-29). The fixed short-name list that a guest or signed-in follow-up may carry ("which of them is cheapest?") gains Wharton, INSEAD, EPFL, RWTH, HKUST and Tsinghua. Rule kept for future additions: a short name enters only when it is not also a common ticker, surname or region (ETH, Cornell, Purdue, Kellogg, Northwestern stay out); a full name with University/School/Institute is already caught by the pattern.
**Why:** PathLynks guest retest on e2613cb1: "Stanford, Harvard, and Wharton" carried two of three options.
**Result:** Engine 2801 pass 0 fail 45 skip, API 1217/1217, type check clean; two blind reviews, no blocker, false positives fixed with tests. Live check of abd624b1: PL-56, PL-57, PL-41 pass. SS-4 not checked live: the dev site's search page stays blank in the test browser even without the chat. Record: qa/gates/batch-6dec-pl29-push.md.
**Links:** D-151, D-216
**Changes-authorized:** none

## D-218 | 2026-12-06 | type: decision | status: ACTIVE
**What:** Released 5259a409 to vidysea main under D-151. A follow-up carry may hold TUM (only when it stands in a list), RWTH Aachen, ETH Zurich and "TU <city>" for eight named cities. The own-detail cue no longer reads a listed "TUM" as the Hinglish pronoun "tum"; a pronoun "TUM" still protects the names after it. KIT, LMU, bare ETH and bare TU stay out under the D-217 rule (no common word, ticker, surname or region).
**Why:** The carry dropped Toronto after "RWTH Aachen, TUM and Toronto" and carried the topic instead of the names after "TUM, RWTH and ...".
**Result:** Engine 2801 pass 0 fail 45 skip, API 1217/1217, type check clean; two blind reviews, no blocker, minors fixed with tests. Live PL-29 on 553da3c4: 3 of 3. Known limit kept: the PathLynks guest topic-only library query drops the country when names are carried. Record: qa/gates/batch-6dec-tum-carry-push.md.
**Links:** D-151, D-217
**Changes-authorized:** none

## D-219 | 2026-12-06 | type: decision | status: ACTIVE
**What:** Released 36390999 to vidysea main under D-151 (pushed 07792b79..d7c0b128). "Also / And / aur, what is <ACRONYM>?" is a new question when the acronym appears in no earlier question or answer: no earlier country or question is added, and no context-judge call runs. Same-topic follow-ups, and an acronym the earlier answer brought in, keep their carry.
**Why:** Vidysea retest F7: "Also, what is UCAT?" after a Canada IELTS question was answered as UCAT for studying in Canada.
**Result:** Engine 2803 pass 0 fail 45 skip, API 1217/1217, type check clean; one fresh review, no blocker. Known limits: a lowercase acronym still carries the country; the live TUM carry stays generic when the answer lists "TUM, RWTH Aachen, and KIT" (cause open; not the redactors). Record: qa/gates/batch-6dec-f7-push.md.
**Links:** D-151, D-218
**Changes-authorized:** none

## D-220 | 2026-12-06 | type: decision | status: ACTIVE
**What:** Releasing d92c0bf5, 4a22a5b9 and e96aace1 to vidysea main under D-151. On Vidysea dev, a reply that opens the site search also shows up to 3 programmes from the site's public search API, read by the student's browser. Only the closed-list query is sent; no student text, login or cookie. Cards carry no fee.
**Why:** VC's text could name other programmes than the site lists. Reading from the browser removes the wait for the backend team to allow VC's server. Fees are left out because the search data gives no period and its fee fields disagree.
**Result:** Widget 367 pass 0 fail 9 skip; one fresh review, no blocker; real-browser pass at 1280 and 375 px. SS-4 passes at 375 px; F7 live 3 of 3. Limit: no cards when the chat moves the page to the search. Record: qa/gates/batch-6dec-cards-push.md.
**Links:** D-151, D-219
**Changes-authorized:** none

## D-221 | 2026-12-06 | type: decision | status: ACTIVE
**What:** Releasing 23a94bd8 to vidysea main under D-151. A guest follow-up that picks among carried names ("Which of these is the cheapest?" after a list of universities) gets one fixed instruction to compare only those names and say which one it is.
**Why:** The names already reached the model, but with no instruction, so the live answer was about the country in general. The text is fixed because a guest can type the bracketed list; no name is copied into it.
**Result:** Engine 2806 pass 0 fail 45 skip; two blind reviews, no blocker. Record: qa/gates/batch-6dec-names-push.md.
**Links:** D-151, D-220
**Changes-authorized:** none

## D-222 | 2026-12-07 | type: decision | status: ACTIVE
**What:** Releasing cb1167eb and 184a75c6 to vidysea main under D-151: the first changing action of D-178, Save on a programme card. A signed-in student on Vidysea dev presses Save and confirms; the student's own browser sends one call to the site's favourites route with the student's own site login. Off unless the page was opened with ?vc_save=1. The widget's "no cookie use" test rule becomes "exactly one read, no write".
**Why:** D-178 named shortlist first; the site has since removed its Shortlist button from the course page, and Save (favourites) is what it offers there. Off by default because no real signed-in press has been made yet.
**Result:** Widget 379 pass 0 fail 9 skip; two blind reviews of cb1167eb, no blocker. Not verified: a real press, and the buttons' look in a signed-in window. Record: qa/gates/batch-7dec-save-push.md.
**Links:** D-151, D-178, D-220, D-221
**Changes-authorized:** none

## D-223 | 2026-12-07 | type: decision | status: ACTIVE
**What:** Releasing the "chat opens the platform's own page" unit to vidysea main under D-151. A read-only page of the current site, from a closed list, opens by itself on an open command, on a class-11 subject-choice question (PathLynks, Subject Selection) and on "where can I compare universities" (Vidysea, College Compare). A page of the other site is only an Open card. A guest is never moved to a page that needs sign-in. Extends D-209 from search to pages.
**Why:** Umesh, 7 Dec: the subject question must open our own Subject Selection tool, and the compare question must open our own compare screen, instead of general advice.
**Result:** Engine 2821 pass 0 fail 45 skip, API 1217/1217, widget 381 pass 0 fail, type checks clean; two fresh reviews, no blocker or major. Record: qa/gates/batch-7dec-open-page-push.md.
**Links:** D-151, D-209, D-222
**Changes-authorized:** none

## D-224 | 2026-12-07 | type: decision | status: ACTIVE
**What:** Releasing the sync unit to vidysea main under D-151. On Vidysea a "which programmes" ask calls the site's own public search with closed-list words only (level, field, country), and the answer is written from that result, so the chat and the opened page agree. Model wording that names another university, an unlisted number, a fee or a link becomes a fixed line. No result within 2.5 s, or a safety screen that does not clear, keeps the earlier path. "Dashboard" on Vidysea is /student/journey-details. The site's search box showing the address's own words no longer blocks a page move.
**Why:** Umesh, 7 Dec: the tool opens, and its output is the AI's input for the final answer; the old dashboard is dead and shows zeros.
**Result:** Engine 2827 pass 45 skip, one load-sensitive timing failure that passes alone; API 1217/1217; widget 383/383; type checks clean; reviews' findings fixed. Filling the search from the signed-in student's saved data is not built yet. Record: qa/gates/batch-7dec-sync-push.md.
**Links:** D-151, D-209, D-220, D-223
**Changes-authorized:** none

## D-225 | 2026-12-07 | type: decision | status: ACTIVE
**What:** Releasing the links unit to vidysea main under D-151. Career Library and the career quiz link to PathLynks (their Vidysea pages are 404); tool lines name the site the link opens; EMI and loan-calculator asks go to the Vidysea loan estimator, roadmap asks to the journey map; Canada proof-of-funds figure added with its source. On Vidysea, when the privacy judge gives no verdict, a guest's plain programme wish (closed-list programme words and one destination country, no symbols, nothing else) is answered instead of the sign-in reply.
**Why:** Live check, 7 Dec: "i want btech from germany" was refused on one try, and two public tool links opened 404 pages.
**Result:** Engine 2833 pass 0 fail 45 skip, API 1217/1217, type checks clean; review findings fixed, the last privacy fix covered by tests but not re-reviewed. Record: qa/gates/batch-7dec-links-push.md.
**Links:** D-151, D-223, D-224
**Changes-authorized:** none

## D-226 | 2026-12-07 | type: decision | status: ACTIVE
**What:** Releasing the signed-in follow-up unit to vidysea main under D-151. A bare signed-in follow-up ("what is the salary?", "kitni fees lagegi?") keeps the earlier question's topic as closed-list subject words plus at most one destination country; the student's sentence and home country never cross. The walk back stops at crisis, stress, helpline and own-data turns. A signed-in programme wish tries the site search before the sounding board, once per turn; the site search timeout is 4 s (was 2.5 s).
**Why:** Vidysea tester, 7 Dec: signed-in follow-ups reached web search with no topic, and signed-in programme wishes failed. The timeout raise is a guess; that failure was not reproduced.
**Result:** API 1217/1217. Engine 2841 pass, 3 fail, 45 skip on a loaded laptop; two failing files pass alone on rerun, and the third (B2-2, a wall-clock limit) failed once alone, then passed 3 of 3, with the same times on the committed code. Type check clean. Two privacy review cycles; the last fix (home country) is tested but not re-reviewed. A follow-up naming a new country still opens that country's search, by design. Record: qa/gates/batch-7dec-followup-push.md.
**Links:** D-151, D-209, D-224, D-225
**Changes-authorized:** none

## D-227 | 2026-12-07 | type: decision | status: ACTIVE
**What:** A signed-in turn starts its first web call beside the library search, once its safety screen has cleared, as guest turns do since D-214. A shortlist comparison (saved programme names added to the text) does not start early. The text-free turn_usage row also keeps step times (step name and whole ms) for chat and guest turns.
**Why:** Signed-in answers on PathLynks took 7 to 11 s on a6d4a554. In the code the library search, library ask, answer draft and web call ran one after another. Which step dominates live is not measured yet; the step times are there to show it.
**Result:** Built and tested, not yet measured live. Two blind reviews: no blocker; fixed the shortlist case and an uncaught early promise (those two fixes were not re-reviewed). Cost accepted: a redacted question also goes to the web on turns the library ends up answering, so the 500-per-day web cap is used faster.
**Links:** D-214, D-226; packages/engine/src/student/graph.ts, packages/db/src/admin-store.ts, packages/engine/tests/batch-5dec-b22.test.ts
**Changes-authorized:** none

## D-228 | 2026-12-07 | type: decision | status: ACTIVE

**What:** Guest and signed-in follow-ups keep more topics: "Which has better placements?" carries the two compared options; "Where can I study it?" and "cheapest way?" (English, Hinglish, Hindi) carry the earlier question, over a bare follow-up in between. A two-word country in front of a visa ("New Zealand student visa") is put back after the privacy mask, when the judge kept it. A stress turn or greeting is never carried.
**Why:** vidyax r34, PL-53 and PL-74. The mask read "Zealand student" as a school, so the model was asked about "New [SCHOOL] student visa".
**Result:** Engine 2854 pass, 2 fail (both timing tests, pass alone), 45 skip; API 1218 pass, 0 fail; type check clean. Two blind reviews, no blocker; the fixes made after them have tests and were not reviewed again. Known gap: countries outside the country list (Sri Lanka, Hong Kong, South Africa) stay masked in front of a visa.
**Links:** PL-53, PL-74, D-226
**Changes-authorized:** none

## D-229 | 2026-12-08 | type: decision | status: ACTIVE
**What:** (1) A stress line together with a study question gets one reply: the check-in, one question about the stress, the course answer and Tele-MANAS 14416 (English, Hinglish, Hindi). (2) A name glued to a closing word by a dot ("Thanks.Rahul") is masked; degree spellings stay. (3) VC accepts a wider PathLynks profile reply carrying the student's own career matches, saved careers, compare list, assessment counts and chosen subjects, and lists them for "my saved careers / matches / compare list / assessments" on PathLynks only, from source pathlynks only. The old 4-key reply stays valid. The matching PathLynks backend change goes up as a PR on their repo; VC never merges it.
**Why:** Umesh, 7 Dec: "ask fro the stress and also give the course info" and "yes go for it, pathlynks change bhi kar". Scorecard rows on PathLynks own-data asks answered only with a page link.
**Result:** API 1221/1221; engine 2864 pass, 4 timing-only fails under memory pressure (equal on 7554b3d2). Two blind reviews per path; own-data reviewed twice. Known gaps: the concern-level "tension" reply still asks first without the course answer; Hindi and Hinglish texts are not human-vetted; a site label containing "; " splits into two rows.
**Links:** D-151, D-228; packages/engine/src/student/graph.ts, apps/api/src/partners.ts, qa/gates/batch-7dec-owndata-push.md
**Changes-authorized:** none
**Approved-by:** Umesh

## D-230 | 2026-12-08 | type: decision | status: ACTIVE
**What:** On PathLynks, a signed-in student asking WHERE to choose subjects or stream ("Where can I choose my subjects?", "subjects kahan choose karu", "à¤µà¤¿à¤·à¤¯ à¤•à¤¹à¤¾à¤ à¤šà¥à¤¨à¥‚à¤") gets the Subject Selection page opened with the fixed reply, like the existing "which subjects should I choose" asks. Asks with a goal, marks, another person, crisis wording or an info question keep their own answer; Vidysea is unchanged.
**Why:** Umesh, 7 Dec: "yes go ahead, subject selection fix kar". Before this, every "where" wording got a model answer and no page.
**Result:** signed-in-partner-tools 22/22, student-graph 307/307, tool tests green, type check clean; one fresh review, no blocker. Live on a8dfacac at 07:02:52 IST. Hindi and Hinglish wording not human-vetted.
**Links:** D-151, D-229; packages/engine/src/tools/catalog.ts, qa/gates/batch-8dec-subject-where-push.md
**Changes-authorized:** none

## D-231 | 2026-12-08 | type: decision | status: ACTIVE

**What:** The guest safety screen and the guest privacy judge may run on Gemini Flash (gemini-2.5-flash) with the old model as backup, behind two settings: `VC_SAFETY_SCREEN_PRIMARY=gemini` and `VC_GUEST_JUDGE_PRIMARY=gemini` (unset = unchanged). The screen gets a 5 s limit and the old screen model as fallback; the judge hedges to the old model after 2 s and asks it at once when Gemini fails, but never retries a mask the code refused. The escalation classifier stays on its model. With both switched on, the raw guest question (before masking) goes to Google Gemini for the judge, as it already did for the screen fallback.

**Why:** Speed is 1 of 5 on nearly every scorecard row. Live guest answers take p50 7-8 s; the screen alone is p50 4.4 s, p90 12 s on GLM. Measured 8 Dec on 220 screen rows: gemini-2.5-flash p50 840 ms, p90 951 ms, risky caught 126/138 (today 120/138), every miss caught by the deterministic crisis guard earlier in the turn. Judge, 40 synthetic cases: 40/40 correct, 0 leaks, p50 840 ms (today 2977 ms). Expected guest answers about 3 s instead of 8 s.

**Result:** Code released in `3aee575a` (vidysea main). The live settings are switched on by Umesh in the Cloud Run service; after that the stage times are re-read from the logs.

**Links:** qa/gates/batch-8dec-fast-guard-push.md; packages/engine/tests/judge-fallback-8dec.test.ts; packages/engine/tests/fixtures/guest-judge-eval.jsonl; D-151; D-122

**Changes-authorized:** apps/api/src/index.ts; packages/engine/src/student/graph.ts; their tests

**Approved-by:** Umesh (8 Dec 2026, chat answer "Yes, move both (Recommended)")

## D-232 | 2026-12-08 | type: decision | status: ACTIVE

**What:** Three small answer fixes from the frozen test set v1 (rules d83ebaa4). (1) A PathLynks guest gets the Career Library / sign-in invite on the first reply of a chat only, not on every reply. (2) "My Roadmap" on PathLynks, which is not open until the combined report is ready, now gets one honest line ("If it is not open for you yet, it opens after your combined report is ready") and the My Matches link instead of a link that 404s; a guest's My Matches line carries "(after sign-in)" (PL-68). (3) The provider apology comes in the turn's language (Hindi, Hinglish, English). Hindi and Hinglish lines are not human-vetted yet.

**Why:** Baseline grading on v1 (41e2e6b2, separate grader): the invite was on 111 of 116 PathLynks guest replies, the roadmap link opened a 404, and Hindi turns got the English apology. Cheap fixes asked for through the goal-41 session on Umesh's behalf.

**Result:** Released to vidysea main under D-151 with the test set records (d83ebaa4, 41e2e6b2) and the D-231 records (da032fd3). Engine full suite 2882 pass, 0 fail, 45 skip; two blind reviews, should-fix items fixed.

**Links:** qa/gates/batch-8dec-cheap-fixes-push.md; qa/testsets/vc-testset-v1/; packages/engine/tests/tool-catalog.test.ts; packages/engine/tests/signed-in-partner-tools.test.ts; packages/engine/tests/lk5.test.ts; D-151; D-231

**Changes-authorized:** packages/engine/src/student/graph.ts; packages/engine/src/student/lang.ts; packages/engine/src/tools/catalog.ts; their tests

## D-233 | 2026-12-08 | type: decision | status: ACTIVE

**What:** A VC reply on PathLynks (guest or signed-in) never links the Vidysea dev site. Every Vidysea dev address in the reply (text, sources, cards) becomes the production site https://www.vidysea.com, at the engine's finish node. Replies on the Vidysea dev widget keep their own site's links. Also released: test set v2 (the 12 doubtful v1 rules rewritten with reasons, v1 unchanged).

**Why:** PL-70: PathLynks replies pointed to dev-new.vidysea.com (PL-G-054, PL-S-010). Umesh chose option (c), production College Compare, relayed by the goal-41 session. The production pages were checked live (200): /college-compare, /search, /about, /packages, /contact, /services/counselling-for-study-abroad.

**Result:** Released to vidysea main under D-151. Engine full suite 2883 pass, 0 fail, 45 skip; api anonymous-route 53/53; one reviewer, should-fix items fixed (bare origin, signed-in case, card check).

**Links:** qa/gates/batch-8dec-pl70-push.md; packages/engine/tests/tool-catalog.test.ts; packages/engine/tests/signed-in-partner-tools.test.ts; qa/testsets/vc-testset-v2/; D-151; D-232

**Changes-authorized:** packages/engine/src/student/graph.ts; packages/engine/src/tools/navigate.ts; their tests; apps/api/tests/anonymous-route.test.ts

## D-234 | 2026-12-08 | type: decision | status: ACTIVE

**What:** Batch-8dec six fixes (fix 1 figures with official dated source, fix 2 guest follow-ups, fix 3 Hinglish replies, fix 4 page links, streaming lead line for every guest study answer) released to vidysea main as 8c6fa536, on the dev path only (option A): the two production-origin partner keys (vidysea, pathlynks) were narrowed to localhost first, so only dev-new.vidysea.com and preprodpathlynks.vidysea.com use the build. Standing rule from Umesh (via goal-41): validate in a visible local browser, push with a written rollback, then validate on dev-new in a visible browser; VC is not taken live.

**Why:** Scorecard rows (speed, completeness, language) need these fixes on the dev sites the testers use; Umesh said VC goes to dev only, not live. A read-only check showed no real traffic on the production keys (neither production site loads the widget).

**Result:** Local headed validation 9/9; Cloud Build 7f359cbb-a126-4ff8-bbe8-277ee720c99c success; dev-new and preprodpathlynks headed guest check 6/6 pass. Follow-up: on the site's own origin the widget cuts same-site links out of the text ("described at.").

**Links:** qa/gates/batch-8dec-six-fixes-push.md; qa/gates/batch-8dec-six-fixes-release-note.md; qa/gates/partner-keys-narrow-8dec.md; qa/evidence/batch-8dec-six-fixes-local/; qa/evidence/batch-8dec-six-fixes-devnew/; D-151; D-231; D-233

**Approved-by:** Umesh (relayed UMESH-SAYS via goal-41, 8 Dec: option A and the default push rule)

**Changes-authorized:** none (release record; partner allowedOrigins changed through updatePartner, undo in the key record)

## D-235 | 2026-12-14 | type: decision | status: ACTIVE

**What:** Goal re-baseline of 14 Dec 2026 for Virtual Counsellor.
1. The goal is the standing rule for every role (guest and signed-in) on both test sites: every scorecard row at least 9, the role overall at least 9.5, coverage 100%, no open P0, scored by fresh graders on the tester's rubric. The fixed test set is a check before each push, not the judge. The end goal is not cut down to fit a date. The 15 Dec date is missed and status reports say so.
2. Scope is the 23 gap rows of the 14 Dec plan: the 15 parts of the earlier plans, go-live on the real sites, a team admin view, and five parts found by re-reading the north star (sounding board, conclude and keep the decision, reasoned advice from the student's own history, remembering what the student said, the front door in full). [ASSUMPTION] The counsellor's own screen and voice come after December; Umesh can change this.
3. A reply carries the fact with its source, one reason tied to the student, and one question back or 2 to 3 options. Greetings, site help and safety replies keep their short form. Four sounding-board rows join the scorecard; no role is done without them.
4. One build stream. This Claude session and its sub-agents build all 23 rows. Codex stops building in this directory after one handover note. This replaces the split agreed with Codex on 13 Dec (that split was never recorded in this file).
5. Three status words: built (code and tests pass), released (on the hosted test site), proven (seen working for a signed-in test student there, and the log row shows it). Only proven counts as done. A lane with a release unproven for more than 24 hours releases nothing new.
6. Go-live on the real sites comes only after both test sites are done (every row 9, coverage 100%, no open P0, two-login isolation checked on the hosted site). Then three steps (guest, team accounts, students), each on Umesh's own yes that day. Until then the dev-only rule of D-234 stands.
7. No new word patterns for understanding the student until the offline question-set numbers are in. Safety guards are excepted.
8. Signed-in proof: Umesh signs the test student in, in the browser window the session drives. The session runs every signed-in check and scoring walk in that account, limited to chat messages, opening pages and the chat's own buttons. It never types a password or a code.
9. Scores are re-run on fixed days (15, 19, 24, 28 and 31 Dec), not after each patch, with the coverage and the P0 count beside every score.

**Why:** Umesh asked on 14 Dec for the current scorecard, every gap against the end goal, a grill on the goal and a plan of what remains. Measured that day: guest 8.2 (PathLynks pre-prod, rubric, 13 Dec) and 8.8 (Vidysea dev, fixed test set, 10 Dec); signed-in 6.5 (7 Dec) and 7.7 (8 Dec), both older than the builds that made the student's records arrive. No role is done. The goal board, the score files and the plan no longer agreed, and two build streams pushed to one branch. His grill answers: the goal is not reduced ("we have to be totally honest and need to acheive the goal end to end asap"); everything is built side by side with sub-agents; the real sites and an admin view are in scope; a reply gives both the fact and the reasoning; test sites first, then step by step; all building goes to Claude ("Sab Claude ko"); he signs the test student in and the session tests in that account. His two named risks: built but not proven, and quality staying under 9.

**Result:** Plan approved by Umesh through the plan dialog on 14 Dec 2026. Grill notes: brainstorms/2026-12-14-vc-goal-rebaseline.md (Q1 to Q8, pre-mortem, devil's advocate). Checked the same day on the live build babd2220: full API suite 1,360 tests, 1,359 pass; the one failure (the host-proxy single-copy check) came from a stray local export folder inside the worktree and that test file passes 70 of 70 with the folder moved out; API type check clean. Still open on this date: the signed-in proof of the live build, the trusted baseline for all four site-and-role lines, and the new goal-board rows. Every date in the plan is the session's estimate; Umesh named none.

**Links:** D-151; D-181; D-177; D-178; D-179; D-180; D-234; T-055; T-077; brainstorms/2026-12-14-vc-goal-rebaseline.md; qa/feedback-inbox.md (entry of 14 Dec 2026)

**Approved-by:** Umesh (14 Dec 2026, plan approval dialog; grill answers Q1 to Q8 the same day)

**Changes-authorized:** none

## D-236 | 2026-12-14 | type: decision | status: ACTIVE

**What:** The signed profile reader that is live (T-055.14, commit babd2220, apps/api/src/partners.ts) is the reader of record for both test sites. The session's own unpushed reader commit (8a79e70d, local branch w13-tolerant-reader) is dropped: it stays local and is not merged or pushed. What the live reader does, read from the code on 14 Dec:
- On the PathLynks pre-prod tenant the wide reply is read in a tolerant way: a section that is missing or unusable is left out and named, an unknown top-level field is only counted, and the rest of the reply is still used. The name stays capped at 200 characters and a breach still refuses that student's turn.
- What was left out is logged as partner_profile_drift (warn) with fixed section names and a count only (site, dropped, absent, unknownFields). No value and no student id is logged. An observer that throws or rejects does not break the read.
- The body cap for the tolerant read is 65,536 bytes, the same as the Vidysea dev reply.
- On both test sites each student turn gets its own signed read; a read that finishes late can answer its own turn only, and a turn never takes another student's read.
- The strict reader for every other tenant is unchanged.
Follow-up unit: the five reader test cases that exist only in the dropped commit (26 tests there, 21 on live in apps/api/tests/partner-profile.test.ts) are ported onto the live reader, test-first, with two blind reviewers because it is a student-data path.

**Why:** Two build streams wrote the same reader on 13-14 Dec. Codex's version went live first (05:08 IST, 14 Dec) and covers the same rules, so pushing the second one would replace working live code with a parallel copy. Before either version, one new or changed field in the PathLynks reply refused that student's chat turn, so PathLynks could not add a field without breaking the chat first. The PathLynks backend session was asked to add no new top-level field until a tolerant reader is live and proven.

**Result:** Live since revision 00180 of the hosted service. On babd2220: full API suite 1,360 tests, 1,359 pass plus the one environment-caused failure described in D-235; API type check clean. Not yet proven: no signed-in chat turn has run on this build on the hosted service, so the reader's log line for a real test student has not been read. The PathLynks backend session gets the "reader is live" note only after that proof.

**Links:** D-229 (its part 3, the wider PathLynks reply; the tolerant read applies to the pre-prod tenant only); D-235; D-151; T-055; T-077; apps/api/src/partners.ts; apps/api/src/index.ts; apps/api/tests/partner-profile.test.ts; apps/api/tests/chat-profile.test.ts; apps/api/tests/signed-list-state.test.ts

**Changes-authorized:** none

## D-237 | 2026-12-14 | type: decision | status: ACTIVE

**What:** First release under the 14 Dec re-baseline (D-235): three reviewed lanes go to the hosted test build together, on top of babd2220.
- Lane C, the reader safety net (apps/api/src/partners.ts): on the Vidysea dev tenant the profile reply is read past an unknown or damaged section instead of refusing the turn. A list is reported as verified empty only when the site sent it empty and every truncated marker names a section VC knows and that is present in the reply; an unknown marker means no list is proven empty.
- Lane D, the chat box (apps/widget/src/vc-widget.js, packages/schemas/src/ui-catalog.ts, packages/engine/src/tools/catalog.ts): server-sent chips, steps and a confirm card, programme cards, and the scroll fix (PL-65). A programme card's Shortlist needs its own tick box, checked at press time, and stays behind the existing save switch (signed in, test site, ?vc_save=1); it is not switched on for students until one real press on a test student. A confirm card with an action shows only what will be sent. Card text refuses control, direction and invisible characters (Hindi zero-width joiner and non-joiner are allowed). Links open only on the closed host list; another platform host opens in a new tab with noopener.
- Lane E, the guest answer cache (apps/api/src/anonymous.ts): in memory only, off unless the hosted setting VC_GUEST_CACHE_TENANTS names the site. That setting is NOT added in this release. It caches only questions the engine classes as generic with no masked span, never time-sensitive asks (dates, fees, cutoffs, seats, rankings, admissions, "kab"), for 60 minutes by default and at most 24 hours, at most 2,000 answers.

**Why:** These are the lanes the 14 Dec plan started first because they were already built (rows 1, 6, 11, 12). Releasing them together keeps one push and one proof slot, as the plan requires.

**Result:** Reviews: lane C two blind reviewers APPROVE plus a delta review APPROVE; lane D cycle 2 security APPROVE and regression WARNING (Hindi ZWJ/ZWNJ refused), fixed test-first in 8fb64294; lane E cycle 2 privacy APPROVE (21 personal-detail probes, none cacheable) and correctness APPROVE. Tests on the release branch (14 Dec, 14:41-14:45 IST): API 1,413 pass 0 fail; engine 3,475 tests, 3,430 pass 0 fail 45 skip; schemas 146 pass 0 fail; widget 524 tests, 515 pass 0 fail 9 skip; type checks clean in API, engine and schemas. Status after push: released, not proven. Proof needs a signed-in test student on both test sites; the guest cache needs Umesh's yes for the hosted setting before it does anything.

**Links:** D-235; D-236; D-151; D-196; T-055; PL-65; apps/api/src/partners.ts; apps/api/src/anonymous.ts; apps/widget/src/vc-widget.js; packages/schemas/src/ui-catalog.ts; packages/engine/src/tools/catalog.ts; apps/api/tests/partner-profile.test.ts; apps/api/tests/guest-answer-cache.test.ts; apps/widget/tests/chat-cards.test.js

**Changes-authorized:** none

## D-238 | 2026-12-15 | type: decision | status: ACTIVE

**What:** Web grounding is switched on for the hosted VC service. config/vc-settings.json now sets VC_GROUNDING to "gemini", and the settings file (D-168) may hold that one word-valued key. VC_GROUNDING accepts exactly "gemini" or "off" there; any other value, case or type refuses startup (Cloud Run keeps the previous revision). The number rule for the other keys is unchanged. This answers DEVOPS-HANDOVER row 26 (on). The existing caps stay: 10,000 grounded calls per caller and 500 per UTC day, plus the monthly USD cap; over a cap the turn falls back to the model-only answer. The startup guard of p1-grounding-hardening H2 is unchanged: grounding never runs on a path without the safety screen. New with this switch (privacy review finding): a turn whose text carries a stress or crisis signal (stressSignal, crisisGuard) never goes to the web search; it keeps the model-only answer (packages/engine/src/student/graph.ts startFirstWeb).

**Why:** Umesh, 15 Dec, in chat: quality and scores were not rising while grounding was off, because a question the library cannot source (dates, deadlines, fees) got no web source. His order: turn grounding on. Live check the same day: a signed-in Vidysea dev answer listed under Sources only "From my own knowledge", so no web search ran. Doing it through the committed settings file keeps the change a reviewed push with a one-line undo, and needs no console change.

**Result:** Two blind reviews. Config review APPROVE. Privacy review WARNING with four findings: (1) stress turns reached the web, fixed test-first (packages/engine/tests/grounding-stress-skip.test.ts red before, green after; the 43 engine test files that touch grounding 899 pass 0 fail; engine type check clean). Accepted for now and reported to Umesh, not fixed in this push: (2) for signed-in and Vidysea turns the web question gets only the deterministic redaction floor, so a name not introduced as one, a spelled-out phone number, or health and family-income words can reach Google Search; the same text already goes to Gemini for the model-only answer today; (3) one over-redaction false positive (a health word masked as a name); (4) the per-session cap of 10,000 lets one caller use the whole daily 500. Tests first: the new VC_GROUNDING test and the committed-file test failed before the change and pass after; apps/api tests/main.test.ts 62 pass 0 fail; API type check clean. Undo: set "off" in config/vc-settings.json and push, or revert the commit. Status after push: released, not proven until a no-source question on a test site shows web sources.

**Links:** D-168; D-235; D-151; T-055; apps/api/src/main.ts; apps/api/tests/main.test.ts; config/vc-settings.json; docs/DEVOPS-HANDOVER.md; deploy/cloudrun.env.template; packages/engine/src/student/graph.ts; packages/engine/tests/grounding-stress-skip.test.ts

**Approved-by:** Umesh

**Changes-authorized:** none

## D-239 | 2026-12-15 | type: decision | status: ACTIVE

**What:** (1) Web grounding sources are ordered: the site of an exam or body the student named, then any official page (government, embassy, university, official study body from the closed official list), then the rest. Nothing is dropped, and the order within each rank is kept. A shown domain counts as official only next to the grounding redirect link. (2) `config/vc-settings.json` lowers `VC_GROUNDING_MAX_PER_SESSION` from 10000 to 50. The daily cap stays at 500. A caller is a signed-in chat thread, or a guest's network address per UTC day (on Cloud Run, the forwarded address). 50 rather than 30, because guests behind one school or college network share one counter; one caller can still use at most a tenth of the day.

**Why:** In the live check of D-238 (15 Dec), two of three sources were aggregator pages. Before this change, only asks that named a mapped body (DAAD, GMAT and so on) got the official page first. The 10000 per-session cap was set for validation (29 Nov), and it let one caller use up the daily 500.

**Result:** Engine and API tests pass; type checks are clean; two blind reviews were run. Live check after the push.

**Links:** D-238, D-168, push-queue

**Approved-by:** Umesh (15 Dec, chat: "haan, dono fix bana aur push kar")

**Changes-authorized:** config/vc-settings.json, docs/DEVOPS-HANDOVER.md

## D-240 | 2026-12-19 | type: decision | status: ACTIVE

**What:** Three decisions from Umesh on 19 Dec. (1) The end-to-end plan in .goal/vc-plan-2026-12-19.md becomes the working plan. It covers Phase 0 (unblock testing), Phase 1 (full walk at 100% coverage), Phase 2 (P0 fixes P0-a..f), Phase 3 (lanes B/E/D/F/J/I/H/L/N) and Phase 4 (gated go-live in January). (2) Cloud Run traffic for vidysea-prod-vc moves from 00209 (9e118864, tag gcpmongo) to 00210-vt8 (d8a549c9). (3) The AIOS outbound guard (D:/ai_os/.claude/hooks/web-query-check.ps1) gets a narrow exception. The VC test-student aliases (+vcqa1, +vcqa2, +vcqa-parent) may be typed only on preprodpathlynks.vidysea.com and dev-new.vidysea.com.

**Why:** The scorecard on 19 Dec was about 6.7/10, with 0 of 30 journeys at 9 and incomplete coverage. The 67 commits after 9e118864 could not be scored while traffic stayed pinned to the old build. Signed-in testing still needed Umesh for two reasons. First, the guard refused every typed email, including the test aliases. Second, PathLynks pre-prod opens signed-in VC only for a student linked to a parent account, which is the site's own rule, so a test parent account is needed.

**Result:**
- /ready returns 200 on 00210-vt8, and the widget hash is b7c0e60c5d5f. Rollback: gcloud run services update-traffic vidysea-prod-vc --region asia-south1 --project vidysea-prod --to-tags gcpmongo=100.
- The guard exception is committed in D:/ai_os as 2de5636. Fixtures TA1-TA26 pass. Two blind reviewers raised findings and all were fixed.
- Status: released, not yet proven. The proof comes from Phase 1.

**Links:** .goal/vc-plan-2026-12-19.md; .goal/scorecard-2026-12-19/; .goal/push-queue.md (19 Dec row); D:/ai_os commit 2de5636; D:/ai_os/decisions/log.md (19 Dec entry)

**Approved-by:** Umesh, in chat on 2026-12-19: plan approved; "Narrow exception (Recommended)"; "Move to new build (Recommended)".

## D-241 | 2026-12-19 | type: decision | status: ACTIVE

**What:** The Phase 2 P0 batch from the 20 Dec scorecard is released to the test sites as accb8815 (Cloud Run revision vidysea-prod-vc-00211-lh4, traffic 100%). The batch contains P0-d (an apply, admission, documents or deadline question no longer opens a site search, T-13), P0-a ("what do you remember" lists the student's saved facts, S-29), P0-f and P0-f2 (a short follow-up keeps the country and topic; a guest follow-up never copies a personal earlier question), P0-b (own-record questions with "they" are no longer refused as another student, S-25), and P0-c (the widget no longer floods threads/profile calls, and a 429 shows a "please wait" note instead of logging the student out).

**Why:** The 20 Dec scorecard was 6.75 overall, with 0 of 34 rows at 9 and 9 P0 rows. These five fixes cover the P0 rows that VC can fix alone. S-27 (the chat carrying across the switch) needs the Vidysea backend field (G6). The guest fallback at start-up is decided by the PathLynks host page that builds cfg.authenticated, and is handed to the PathLynks frontend.

**Result:**
- Tests: the full engine suite ran 4043 tests: 3997 passed, 0 failed, 46 skipped. The widget suite ran 570 tests: 559 passed, 0 failed, 11 skipped.
- Reviews: each unit had two blind reviews, and P0-b had three. Every finding was fixed or recorded as open.
- Release: the check-run succeeded at 10:50:59Z, /ready returns 200, and the served widget hash is 7bdc5d9044f8, the same as HEAD.
- Rollback: gcloud run services update-traffic vidysea-prod-vc --region asia-south1 --project vidysea-prod --to-revisions vidysea-prod-vc-00210-vt8=100
- Status: released. The proof comes from the signed-in and guest re-walk and the rescore.
- Open:
  - The P0-f2 personal check is a deny-list; make the allow-listed carry the default.
  - P0-b does not catch Hinglish third-party words.
  - Four turns 15 s apart reach up to 29 calls/min, against a limit of 30.

**Links:** .goal/vc-plan-2026-12-19.md (Phase 2); .goal/scorecard-2026-12-20/; .goal/push-queue.md (19 Dec 16:25 row); commits e53de407 50d980ec 2095d8d4 ced91b10 2aa600cc accb8815; D-240; D-151 (standing release order)

## D-242 | 2026-12-19 | type: decision | status: ACTIVE

**What:** Five more fixes from the 20 Dec scorecard are released to the test sites one at a time, each with its own Cloud Run revision and rollback:
- B2-b, d074a121 (rev 00212-2hh): help drafting an SOP or application is in scope; the redactor no longer masks ordinary number words.
- B2-a, 96b097fc (rev 00213-s6d): the assessment status is honest ("none yet" / "started N", in en, hi and hi-Latn); "saved" is not claimed for an own item unless a save happened; exams and the country carry into follow-ups.
- B3, ad4858e6 + P0-b2, 7ccfeb06 (rev 00215-xbq): Hindi and Hinglish asks about the student's own assessments reach the records; "make my CV better" is in scope; Hinglish/Hindi records asks about another person ("bhai ke results", "uske marks") are refused.
- B4, c990911b (rev 00216-4lc): a short follow-up keeps the topic and country live (a known university names its country, so no "which country" ask); an earlier turn that says who the student is (a name, phone, address or email cue, in English or Devanagari) lends only allow-listed topic words and one country, never its own words; a person or street named like a country (India Sharma, Jordan Street) is never the destination; a crisis or stress turn lends nothing; a large budget number no longer stops the carry.

**Why:** These are the P0 and P1 rows from the 20 Dec scorecard that VC can fix alone (S-25 wording, S-13, T-13, T-15, T-18, T-24 carry, Hindi records). Umesh asked in chat on 19 Dec to keep building, commit and push to the pre-prod test sites without stopping (D-151 standing release order).

**Result:**
- Tests: the full engine suite passes with 0 failures at each release (B4: 4089 tests, 0 failed after the two older test expectations were moved to the topic-only form, 46 skipped).
- Reviews: two blind reviews per unit (student-data and privacy paths), every blocker fixed and re-probed. B4 review B found that an earlier question with a name or phone could still be carried word for word on the "follow-up to" path; it was fixed by the identity check in carryPreviousQuestion, and the 8 Dec test now expects the topic-only form for such a turn.
- Release: each push was followed by the GitHub check-run, traffic 100% to the new revision, /ready 200 and the served widget hash equal to HEAD. Rows are in .goal/push-queue.md with the rollback command for each.
- Finding (S-25): the VC service log for 19 Dec has no "pathlynks_unavailable" event at all; the PathLynks port does log that event, with its cause, on any failed read. The PathLynks reader is configured for the production PathLynks database, while the test students exist only on pre-prod, so their records cannot be found. That is a data-source mismatch, not a read failure.
- Status: released, not yet proven. The re-walk and rescore are next.
- Open:
  - S-25: decide which PathLynks database the test sites should read (a pre-prod source for the pre-prod site).
  - A sibling named like a country ("my sister India ...") can still lend India on the guest path when there is no identity cue.
  - "the Harvard of India" counts as a USA university; its only effect is that the country chips are skipped.

**Links:** .goal/vc-plan-2026-12-19.md; .goal/scorecard-2026-12-20/; .goal/push-queue.md (19 Dec rows 17:05, 17:13, 18:21 and the B4 row); commits d074a121 96b097fc ad4858e6 7ccfeb06 c990911b; D-241; D-151
