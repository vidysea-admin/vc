# Intent: counsellor-panel (DRAFT, 2026-11-22)

**Originator:** Umesh (asked in chat, 22 Nov 2026), from the CEO's north star. **Date:** 2026-11-22. **Status:** draft. No plan approval has been given. No product code exists.

Task: T-072 (`TASKS.md`). Related rows: T-010 (live cards; the passing scope was never integrated) and T-050 (card feedback; open).

Sources read on 22 Nov 2026 at `9256b85a` (this worktree's head, branch `wave/counsellor-panel`):
- `docs/intent.md:39-45` (the user types), `qa/adapter.json` (`personas`), `docs/plan.md:94, 105, 107, 244-249`, `ARCHITECTURE.md:15`.
- `qa/contracts/counselling-engine.md`: B1 (line 39), B5 (178), B9 (205), B17 (279), B18 (293), B21 (318), and the non-goal at line 582.
- The earlier work, commit `a252ce11` (27 Sept 2026, "T-010 live cards + verifier"), and the cycle 3 FAIL verdict in commit `fb5959cd` (`qa/verdicts/t-010-live-cards.md` at that commit) with `qa/debug/t-010-live-cards-cycle3.md`.
- Today's code: `packages/engine/src/cards/`, `apps/web/src/`, `apps/web/demo/seed.ts`, `apps/api/src/server.ts:491-551`.

The CEO's north star is cited by reference (Google Doc "Virtual Counsellor", North star tab). It is not copied here.

Audience: `external-ui [ASSUMPTION: maker]`. The project docs name no `Audience:` line for the counsellor side. B21 says the production UI is built by the client's team and that `apps/web` is VC's reference and test UI (`qa/contracts/counselling-engine.md:318-355`, the "UI" bullet). The screen is shown to people outside the build team (the client team, the persona walks, the release video), so it is written as if an outsider reads it.

## Problem
The API can already return suggestion cards for a live counselling session. `POST /v1/students/{studentId}/sessions/{sessionId}/cards` returns at most 3 verified cards, each with its sources (`apps/api/src/server.ts:501-527`; the schema is `packages/engine/src/cards/schemas.ts:119-144`). No screen in `apps/web` shows them to the counsellor. The CEO's product goal is a side panel that says what it suggests and why. The AI assists, the human decides, and it is never a script (project O1, `docs/intent.md`).

A cards panel was built in `a252ce11` and never integrated. Its unit (T-010) failed its check three times on two engine criteria, B1 (no script) and B18 (context relevance), and stalled at cycle 3 (`TASKS.md`, T-010 row). Both failures sit in the engine's card filters, not in the screen (see "What the T-010 verdicts say about the web files" in `spec.md`). So the screen was left behind with the engine work. `TASKS.md` records a split recovery for T-010, and this unit is its web half.

What the code shows today:
- The web slice of `a252ce11` (13 files) does not fit `integrate/vc-22nov` as it stands. The engine tightened: live cards need a tenant-scoped database (`packages/engine/src/cards/graph.ts:80-83`), a mandatory model check through the `verifier` skill (`nodes.ts:229-262`), and card feedback now always throws `CardFeedbackUnavailableError` (`graph.ts:299-310`). The web labels file became two dictionaries, English and Hindi (`apps/web/src/components/labels.ts:10, 86, 166`). The demo seed has no live window. Details are in `plan.md`.
- `apps/web` has the approval screen (`/approvals/[threadId]`), the new-session screen and the admin console. It has no screen for the live window.
- Card feedback cannot be saved. The API route answers 503 (`server.ts:527-551`) and the engine refuses (`graph.ts:299-310`). T-050 is open. A thumbs control on the screen would be a control that does nothing.

## Proposed outcomes
Each outcome can be observed on the running screen or in a test. The clause text for the contract is in the proposal appended to `qa/feedback-inbox.md`.

- **O1: the screen exists.** `/sessions/live` in `apps/web` shows a live window and its cards for a synthetic demo student. The home page links to it. The screen says, in words from the labels file, that it is a reference screen on synthetic demo data.
- **O2: at most 3 cards, each with its why.** Each card shows its type, its prompt, its confidence and its sources. A source shows its quote when the engine returned one. Sources are visible without a click. A concern check-in comes first.
- **O3: safety first.** An escalated result shows an escalation block and no card.
- **O4: plain failure messages.** Consent missing (403), access refused (403) and cards unavailable (503) each show a short plain message and no card.
- **O5: the screen writes no sentence.** Every word the screen writes is a label from the labels file, in English and in Hindi. No label is a full sentence for the counsellor to read out (B1). Card text, quotes, ids and the transcript are data from the engine and the demo window, never written by the screen.
- **O6: no fake feedback.** The screen has no thumbs control, no "saved" message and no feedback route.
- **O7: quiet mode.** A toggle asks for only the concern check-in. The hidden cards are counted, never shown.
- **O8: typed boundaries (B5).** The request body is parsed with the engine's Zod input schema. Every response body is parsed with a Zod schema before it is sent, and again before the panel uses it.
- **O9: demo data only.** The screen runs on the in-process runtime with synthetic data. Live mode has no cards path.

## Affected users and systems

### User types
No new user type. These are the counsellor types already confirmed in `docs/intent.md:39-45`. Each carries `Confirmed: Umesh, 2026-09-26` in that table. The values below are the docs' own. Where the docs give none, the field reads "not stated". The click-level flow per type is in `spec.md`.

| id | who (docs) | goal (docs) | blocks on (docs) | language | literacy | device |
|---|---|---|---|---|---|---|
| sapna-expert | top Indian counsellor, the benchmark (B22) | the reviewer of VC's suggestions | anything script-like; shallow advice | not stated | not stated | not stated |
| gaurav-pm | IIT product manager, no counselling background | run a good session with VC as sounding board | jargon; no "why" behind a suggestion | not stated | not stated | not stated |
| gaurav-bhaiya | office staff, about 12th pass | finish every flow in Hindi, by voice | any typing; English-only screens | `hi` | understands and speaks Hindi; does not read English; cannot write | not stated |
| jaipur-counsellor | tier-2-city counsellor, 1-2 years | approve the scribe's facts after a session quickly | unclear labels; long review lists | not stated | not stated | not stated |
| school-counsellor | school counsellor | a student's profile across sessions | missing history; nothing to cite | not stated | not stated | not stated |
| govt-teacher | government-school teacher, first laptop, Hindi-first | use it unaided | any hidden step | `hi` | not stated | laptop |
| uk-counsellor, us-counselor, au-agent, ca-consultant | policy personas (GDPR/UCAS/UKVI, FERPA/NACAC, ESOS/PIER, licensed-only visa advice) | VC never breaches their market's rule | a suggestion that breaks the rule | not stated | not stated | not stated |

The student is not a user of this screen. The screen shows a window of a counselling session for the counsellor.

### Systems
- `apps/web/src/` (the reference UI), `apps/web/demo/seed.ts` (the demo runtime) and `apps/web/tests/`.
- Read only, not edited: `packages/engine/src/cards/` (`runLiveCards`, the result schema), `apps/api/src/server.ts:491-551` (the route the screen mirrors), `packages/db` (tenant scope).
- Not touched: `qa/contracts/`, the admin screens under `apps/web/src/app/admin/`, `apps/widget`, `mcp/`.

## Constraints
- No script (B1). The screen composes no sentence. A fixed list of advice lines on screen would count as a script.
- Synthetic data only (B13). The demo window, the student, the facts and the knowledge base answer are invented. No network. Nothing is read from `MONGODB_URL` (B8).
- The production counsellor UI is the client team's (B21, and the non-goal at `qa/contracts/counselling-engine.md:582`: "The production counsellor UI. It is built by the client's team (B21)."). This screen is a reference screen and says so.
- Typed boundaries (B5). Every request and response body has a Zod schema.
- Hindi and English both work (the existing dictionaries, `labels.ts`). The P1 non-goal on "Hindi labels" at `qa/contracts/counselling-engine.md:579` covers the student surface only. This is the counsellor screen, and Hindi labels already exist in `apps/web` (D078).
- Edit existing files in place. New files are limited to those `a252ce11` added, minus the feedback route (see Decisions taken). Each new file is named in `plan.md` with the reason no existing file can hold it.
- The engine's card filters are not changed here. The screen shows what the engine returns. It makes no claim that B1 or B18 are met (they are not: T-010 stalled on both).

## Non-goals
- The production counsellor UI (B21).
- Card feedback, a thumbs control, or any "saved" message (T-050).
- Any change to `packages/engine/src/cards/`, `apps/api/src/`, `qa/contracts/` or the admin screens.
- Live student data, a login, or a JWT path in `apps/web`. The authenticated path is the `/v1` API.
- Counsellor voice input on this screen (see Open questions, Q1).
- Showing a profile or knowledge base source as a fact key and value. The engine returns an id and, for a transcript source, a quote (see Q2).
- Fixing the B1 and B18 leaks that stalled T-010. Those are separate recovery units.

## Decisions taken (maker defaults, owner informed)
Fixed by the maker before this plan. Umesh asked for the port in chat on 22 Nov 2026 and is informed. None of them is a question for him now.
- It is a reference screen in `apps/web`, and the screen says so in words that come from the labels file. The production counsellor UI stays the client team's (B21).
- Data path: the in-process runtime on synthetic demo data, as today's pages. No login. No live student data.
- Feedback is ported (changed 28 Dec, freeze feature 9 / T-050; the API now saves a thumb). The screen has two thumbs per card when the server has a counsellor identity, and shows "saved" only after the server confirmed. `apps/web/src/app/api/cards/feedback/route.ts` exists.
- The conversation turns come from the synthetic demo window in `apps/web/demo/seed.ts`.
- User types: only the counsellor types already confirmed in `docs/intent.md`. No new user type.
- New files are limited to those `a252ce11` added, minus the feedback route.

Defaults added by the planner in this pass. They follow from reading today's code. The owner has not seen them. Each is one line to change.
- Live mode (`VC_WEB_MODE=live`) has no cards path. Today's `connectFromEnv` returns an unscoped database (`packages/db/src/client.ts:216-227`) and the engine refuses an unscoped one (`packages/engine/src/cards/graph.ts:80-83`, `tenantIdOf` at `packages/db/src/tenant.ts:73-75`). The web app has no tenant source. So in live mode the service answers 503 "cards unavailable".
- Sources are open by default (no click), because `govt-teacher` blocks on "any hidden step" and the CEO's goal is "what it suggests and why".
- The page asks the service, not the engine, so the 403 and 503 states have one code path. The pre-brief comes from the result (`schemas.ts:143`, `preBrief`), so the separate pre-brief call of `a252ce11` is dropped.
- An escalated result shows the level (concern or crisis) from a label and the turn id of the flagged turn. It does not show the engine's `message`. That text (`packages/engine/src/guards/crisis.ts:611-626`) is written to the student ("Hey - what you just shared matters more...") and would be a line to read out (B1).
- Two separate 403 messages: "Consent required" (no consent row) and "Access refused" (consent or erasure fence lost during the run). One message for both would mislead a counsellor when a student is under erasure.
- The route path is `/sessions/live`, as in `a252ce11`.

## Open questions
- **Q1: voice for `gaurav-bhaiya`.** B17 says every flow he walks "must be finishable in Hindi and by voice, with no typing required." **PARKED: voice input is a separate capability that no screen in `apps/web` has, and it is not part of a card port.** The panel needs no typing (a language select, a checkbox, a button and a link). Hindi works. "By voice" does not. The checker will log it as a persona finding. Expected severity is the checker's call.
- **Q2: the depth of the "why".** A profile or knowledge base source comes back as a type and an id, with no quote. The pre-brief lists the known facts but not their ids, so the screen cannot show "budget: 20 lakh" beside a card that cites it. **PARKED: resolving an id needs the engine or the API to return the fact, and both are on the never-change list of this unit.** The screen shows the source kind (from a label), the id (data) and the quote when present.
- **Q3: does the escalation block show the engine's message text?** Answered: no, level and turn id only (above).
- **Q4: who checks the Hindi wording of the new labels?** Answered: the plan proposes wording; a Hindi reader checks it at the `gaurav-bhaiya` and `govt-teacher` walk. The wording is not final until then.
- **Q5: does today's engine let enough demo cards through to show 3?** Answered as a rule: the builder measures it at the commit under test (a run, not a copy of the 27 Sept counts). If the demo window cannot show 3 cards under today's rules, the demo planner's candidate cards change. The engine does not.
- **Q6: live data on this screen.** **PARKED: it needs a tenant-scoped database and a counsellor identity in `apps/web` (B21 JWT), and a decision on consent purposes for in-session cards. It is the client team's path through `/v1`.**
- **Q7: feedback.** **PARKED: T-050.**
- **Q8: the route path.** Answered: `/sessions/live`.
- **Q9: does a screen for cards promise more than the engine delivers?** Answered: the screen shows what the engine returns and claims no more. T-010's open B1 and B18 leaks stay with the recovery units named in the `TASKS.md` T-010 row. The proposed contract criterion says what it does not cover.
