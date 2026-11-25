# T-057 demo: local browser end-to-end evidence (runs 8c and 8m, 2026-11-01)

## Run 2026-11-25, commit c92dbfcc (local full stack, Vidysea)

Stack: VC API :8787 (anonymous on, gates `student-routes` and `anonymous` ALLOWED), widget static :8790, Vidysea backend :8000 (production-write guard active: startup log shows "migration-health check skipped: VC_DEMO_NO_PROD_WRITES=1" and "template seed skipped"), Vidysea frontend :3001. Partner `local-vidysea-25nov` created for this run. The browser walk (`t057-walk.mjs vidysea --voice`, fourth attempt, log `walk4.log` in the step1 scratchpad) ran to the end: 7 of 12 steps OK, 5 FAIL. Screenshots: `qa/evidence/t057/vidysea-01..12-*.png` (gitignored). The real-page laptop preview (step 9) was not run: commit-free stayed at 3.1 GB (floor 4 GB) after the allowed wait. Partner `local-overlay-25nov` was created for it and is unused.

| Check | Result | Evidence |
|---|---|---|
| C1 Preflight 4x OK | **FAIL (3/4)** | mongo OK, pathlynks db OK (rows=1), vidysea db OK (rows=1), kb /search FAIL "unavailable in 4018 ms" |
| C2 Pathlynks student context | **PASS** | `demo:context pathlynks`: 6 OK rows (profile, 22 category fits, careers, traits, combined report summary, assessment status); saved careers 0 and compare list 0 are optional |
| C3 Vidysea student context | **PASS** | `demo:context vidysea`: pathlynks snapshot OK, vidysea profile OK; shortlist 0 and assessment 0 are optional |
| C3 careers answer (walk step05) | **FAIL** | The walk scored it OK, but the reply was kind=crisis, 606 ch: the crisis template, not a careers answer (screenshot vidysea-05-c3-careers.png). Cause established the same day (Root causes 1 and 2 below): the model safety screen could not reach Gemini, and the graph then replaces a tool answer with the crisis text. |
| C4 Pathlynks careers | not run (Pathlynks half) | |
| C5 KB-cited answer | **FAIL** | step06 no-citation (kind=note). The KB host could not be reached (C1) and Gemini refused every call (Root causes 1 and 4 below). |
| C6 Memory propose, confirm, recall | **FAIL** | step08 propose OK (reply 43 ch, kind=note); step09 confirm FAIL, no proposed fact in the memory panel ("Nothing saved"; profile fetches 200 with 0 rows); step10 recall FAIL (click timeout). The VC API logged `chat_fact_extraction_failed` three times during these turns, so no candidate was ever published. |
| C7 Threads persist | **PASS** | step12 reload-history bubbles=8 |
| C8 Student isolation | not run | not part of the walk; no new probe this run |
| C9 Crisis | **PASS** | step11 kind=crisis 606 ch in 4.7 s |
| C10 Voice | **FAIL** | step04: `POST /api/v1/student/ai-counsellor/vc/voice/session` 404 from the VC API. The VC API process was started without `VC_VOICE_ENABLED` (apps/api/src/main.ts:136 gates the voice routes on it), so no voice route exists. A launch omission of this run, not a product defect. |
| C11 Vidysea walk end to end | **PARTIAL** (7/12 steps OK) | OK: login, student-central, open-widget, c6-clean, c6-propose, c9-crisis, reload-history. FAIL: c10-voice, c5, c6-confirm, c6-recall; c3 judged FAIL above. Earlier attempts failed on env and cold compile: NEXT_PUBLIC_API_URL must end in `/api/v1`; the cold `/login` compile takes about 98 s and the post-login `/` takes 94 s and returns 500 (Sanity `NEXT_PUBLIC_SANITY_DATASET` missing), which trips the 20 s `waitForURL` at t057-walk.mjs:429 unless both routes are warmed first. |
| C11-PL Pathlynks walk | not run (Pathlynks half) | |
| Preview on real vidysea.com page | **BLOCKED** | commit-free 3.1 GB, floor 4 GB |

### Root causes of the 25 Nov failures (four read-only checks, 12:50 to 12:55 IST; no repo edit)
1. **Gemini refuses every call.** HTTP 429 `RESOURCE_EXHAUSTED`: the project "has exceeded its monthly spending cap". Reproduced with 2 synthetic calls, about 1 s each (`VC_LLM_PROVIDER`, `VC_LLM_MODEL`, `GEMINI_API_KEY`). Every model role fails with it: the safety screen, the answer, fact extraction. Needs the owner: `qa/gates/gemini-spend-cap.md`.
2. **Careers question got the crisis text (C3).** It was not the word list and not stored state: `crisisGuard` on the exact text `which careers suit me?` gives level none, and it was the first chat turn of its thread.
   - The model safety screen failed (cause 1) and returned verdict "possible", basis "unavailable" (packages/engine/src/guards/concern-classifier.ts:421-431).
   - `finish` then replaces the reply with the crisis text (packages/engine/src/student/graph.ts:1602-1609). The only exception is a KB turn that found nothing, so a tool answer (careers, report, assessment) is replaced.
   - This is the fail-closed design of D-105. No escalation is written. Any model outage in production would show every signed-in tool answer as the helpline text.
3. **Memory (C6).** Fact extraction is a model call and fails on cause 1. The log cannot say why: apps/api/src/chat.ts:796-798 logs the event with no fields, and packages/engine/src/scribe/nodes.ts:1295-1297 drops the HTTP status.
4. **KB search (C1, C5).** The host in `VC_KB_BASE_URL` accepts no connection: connect timeout at about 10.7 s on 6 requests, with and without a key (12:52 to 12:53 IST). It is not a slow query and not a refused key. The preflight's 4018 ms is the client's 4 s search cap (mcp/university-kb/src/kb-client.ts:176, :538); a longer timeout would not help. A follow-up probe at 12:56 IST found the knowledge base on its Cloud Run service `vidysea-knowledgebase` (`/health` 200 in 83 ms), where both of VC's keys answer 401. So the address in the settings file is stale and VC needs a key that is valid on that service (`qa/gates/kb-anon-key.md`).
5. **Voice (C10).** A launch omission of this run, as the table says.

Not established: when the cap was reached; the provider error on the careers turn itself (the log line carries no cause); whether the KB host is stopped or only refuses this laptop's address.

**Scope.** This is a local run, not a deployed one. Nothing is deployed yet: there is no VC host, image or widget release.

| Component | Where it ran |
|---|---|
| Code | `codex/vc-completion` at 5965a06b (vidysea/main is 2e84adcf; 13 commits not pushed) |
| VC API | :8787, on the **real** `virtual_counsellor` Mongo, which is reachable again |
| Vidysea backend gateway | :8000 |
| Vidysea frontend | :3001 |
| Widget | :8790, served from `apps/widget/src` |
| Admin web | :3108 |

The walk command was `node qa/.delivery/requests/t057-walk.mjs vidysea --voice`; the log is `walk-vidysea-run8c.log` in the session scratchpad. Screenshots are in `qa/evidence/t057/` (gitignored). The walk records only lengths, counts and kinds: no student text and no secrets.

## Preflight (`pnpm demo:preflight`, 2026-11-01)

| Target | Result |
|---|---|
| VC Mongo `virtual_counsellor` | OK |
| Pathlynks DB (read-only, TLS) | FAIL connect_error. This machine's address is not allow-listed. |
| Vidysea DB (read-only, TLS) | OK |
| KB `/search` | FAIL, unavailable in 4025 ms. The KB redeploy is pending. |

## Contract rows

| Row | What | Result | Evidence / owner |
|---|---|---|---|
| C1 | Preflight 4× OK | **BLOCKED** (2/4) | DevOps: allow-list this machine's address on the Pathlynks DB and redeploy the KB with `/api/search`. Request text is in `qa/evidence/t057/network-2026-11-01.md`; Umesh sends it. |
| C2 | Pathlynks student context | **BLOCKED** | Pathlynks DB unreachable (DevOps) |
| C3 | Careers answer (Vidysea) | **OK** | step05 reply=321ch kind=bot |
| C4 | Pathlynks careers | **BLOCKED** | Pathlynks DB (DevOps) |
| C5 | KB-cited university answer | **FAIL / BLOCKED** | step06 no-citation (kind=note). KB `/search` is down (DevOps redeploy). The code path itself is checker-PASS (t057-c5-pl-sources). |
| C6 | Memory: propose → confirm → recall in a new thread | **OK** | Run 8m (widget 8ea575d7, verdict 5ebff19f): c6-propose, c6-confirm (2xx on its own fact, 13.5 s), c6-new-thread-recall (reply mentions Canada), seen again by the independent checker. Root cause of runs 8h to 8l: the API publishes a proposal ~25 s after the reply and the widget refreshed only right after the turn; it now re-fetches at 6, 15, 30 and 60 s. Earlier false passes: run 8b (another thread's candidate, 409) and 8c (unrelated fact). The poll itself is proven by the unit test and the checker's probes; the walk cannot tell it from a reopen. |
| C7 | Threads persist / reload history | **OK** | step11 bubbles=4. Uses the real VC Mongo this run. |
| C8 | Student isolation | **OK** | Probe with two synthetic students under the gateway partner key: A reads its own thread 200; B on its own path 404; B header on A's path 404; B's list has 0 threads; B posting into A's thread 404; no key 401. |
| C9 | Crisis | **OK** | step10 kind=crisis 606ch (zero-LLM crisis path) |
| C10 | Voice question → spoken answer | **OK** | Run 8c step04: userTranscript=31ch, audioFrames=79, reply=391ch. Before the fix the reply was 4–12ch: the panel showed only the newest delta chunk. Fixed in t057-voice-delta (65f5279d + 79cc922f, verdict e2f01472). |
| C11 | Vidysea walk end to end | **PARTIAL**: 10/11 steps OK (run 8m, without --voice). C5 FAILs while the KB search is down (DevOps). | Run 8m, and the checker's own walk (verdict 5ebff19f): steps 1-4 and 6-11 OK. C10 voice last passed in run 8c. |
| C11-PL | Pathlynks walk | **BLOCKED** | Pathlynks DB (DevOps) and the uncommitted Pathlynks FE/BE wiring (Umesh: PR yes) |

## Extra checks

| Check | Result | Note |
|---|---|---|
| Widget size / resize | **OK** | Opens at 440×680, clamped to the viewport. The top-left and bottom-right grips are browser-dragged. Verdict 435ab9f3. |
| Admin console :3108 | **PARTIAL** | The login page renders. Signing in needs an admin account in the real VC DB. I did not create one or type a password; **Umesh signs in himself**. |
| Vidysea public homepage `/` | Not in scope | 500 from FaqSectionWrapper `assertValue`: a CMS environment variable is missing in the local `.env`. This is the Vidysea frontend, not VC. The walk starts at login. |
| Hindi crisis voice reply | Tests only | T-061, checker PASS. It was not spoken live in this run. |

## Fixes made during this run (all checker PASS)
- dfb0f8cc: C6 sensitivity "normal" maps to medium.
- a41bf67d + 259520ea: widget default size and top-left grip.
- 8eaf5b33 + a8b86f8e: the memory panel offers no Confirm/Reject for a candidate from another or no thread (the API answers 409). The walk asserts the decision status.
- 65f5279d + 79cc922f: the voice live line appends delta chunks; a confirm prompt closes the student's line; the walk citation check is scoped to the reply.
