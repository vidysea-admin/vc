# Manifest - counsellor-panel (T-072: counsellor reference screen `/sessions/live` in apps/web)
**Contract:** `qa/contracts/counselling-engine.md` B25.1 to B25.13 (lines 588 to 684), quoted in full below. The contract wins over the plan, the spec and any message.
**Goal task:** T-072
**Date:** 2026-11-22
**Issues addressed:** none
**Executor:** one Sonnet build agent (parts U1 to U4, two small fixes, then a review repair), dispatched by the main session (maker). The maker wrote the plan and this manifest's frame; the build agent wrote the code, the evidence files and the persona lines from its own browser run.
**Executor rationale:** one owner for the web files of one app (`CardsPanel.tsx`, `labels.ts`, `contracts.ts`, `cards-service.ts` share the view schema and the labels). Worktree `D:\vc\.worktrees\counsellor-panel`, branch `wave/counsellor-panel`, base 9256b85a.
**Fix cycle:** 0
**Status:** checked-PASS (verdict qa/verdicts/counsellor-panel.md, cycle 0, e3a4f36f)

Policy-Version: proportional-verification/2026-11-22.19

## Read this first: what this unit does not prove
- **No real counsellor used it and no real or live student data was read.** The screen runs only on the in-process demo runtime with synthetic ids. Live mode answers 503 and reads nothing (B25.9). Whether the cards help a counsellor is NOT-YET-MEASURED, as the contract says.
- **No full suite was run**, no other web test file than the six named below, no admin test. `tsc --noEmit` on `apps/web` was run once (exit 0).
- **The Hindi labels were not read by a Hindi reader.** They follow the plan's wording table; the build agent wrote nothing beyond it. B25.12 records the same limit (Q4 in the spec).
- **Card prompts, quotes, pre-brief items and the transcript stay English under Hindi labels** (B25.12 records this as a finding, not a label defect). The screen does not translate data.
- **Voice input is not provided** (`gaurav-bhaiya`). The gate is answered (see "Persona walk lines" below); whether the `[PROPOSED]` mark on B25.12 can come off is the checker's edit, not the maker's.
- **The page title comes from the root layout**, not from this unit.
- **The first falsification hold was void.** The runner used the wrong `bash` on PATH (the Windows WSL launcher), so every mutant ended as an error with no test output, and one mutant never committed. Nothing was read as red from it. The runner was fixed and the table below is from the rerun.
- **Parts of the repair are proved by the browser only, not by a test.** `apps/web` has no DOM or component test setup, and none was added. See "What changed" and the capability table: the tests drive a pure controller; that the real checkbox and button call it, where keyboard focus sits, and the live region being announced are NOT test-proved (the first two were seen in a real browser; the screen-reader announcement was not run at all).
- **No push, no deploy, no merge.**

## Criteria (verbatim from the contract, lines 588 to 683)
> - **B25.1 (entry and notice):** the home page `/` has a link to `/sessions/live` whose text is a label
>   (`liveLinkHome`, `data-testid="live-cards-link"`). `/sessions/live` shows two chips, "Reference screen" and
>   "Synthetic demo data", from the labels file, in English and in Hindi. An unknown locale cookie falls back to English.
>   *Instrument:* `apps/web/tests/cards-ui.test.tsx` on rendered markup (en, hi, unknown cookie) plus the real-browser run.
> - **B25.2 (cards, sources, order):** at most 3 cards are on screen, whatever the result holds. Each card shows its type
>   (enum label), its prompt (data), its confidence (`NN%` and the `.conf` meter) and at least one source, all visible on
>   first render with no click (the sources block is `<details open>` and the markup of a 3-source card holds all three).
>   A transcript source shows its quote when the engine returned one; a profile or knowledge-base source shows its kind
>   label and its id only. Whatever the order of the result, a `check-in` card is rendered first (stable order for the
>   rest). The pre-brief shows three headings (already known, still open, do not ask); an empty list shows the heading
>   only. Held, hidden-by-quiet and dropped-as-unverified counts are shown as numbers with labels. *Instrument:*
>   `cards-ui.test.tsx` (static markup) and the real-browser run. *Hostile:* confidence 0.0 and 1.0; a source with no
>   quote; three sources on one card; a hand-built result with the check-in last; empty cards, empty pre-brief, all counts 0
>   and very large counts; a 10,000-character single-word prompt and a 10,000-character quote (rendered, escaped, no throw).
> - **B25.3 (typed boundaries, fail closed; B5):** `POST /api/cards` parses the body with the engine's
>   `LiveCardsInputSchema` (re-exported as `CardsRequestSchema`) and answers 400 `invalid` on failure, never a 500, and never
>   calls the engine on a bad body. Every response body is parsed with a Zod schema (`CardsViewSchema`) before it is sent,
>   and the panel parses the same schema before it renders. A result that fails that parse yields `cards_unavailable`
>   (503) with no card and nothing of the failed result in the body. The refused results include: 4 cards; a card with no
>   source; a card whose prompt is script-like by the shared `CardSchema` B1 refine; a quiet result holding a non-check-in
>   card; `droppedCount` different from `dropped.length`. The panel never truncates a 4-card result to 3: it shows the
>   unavailable state. *Instrument:* `apps/web/tests/cards-api.test.ts` and `cards-ui.test.tsx`. *Hostile:* bodies `{}`,
>   `turns: []`, one extra key, a bare string, duplicate `turnId`s, 201 turns, `null`, malformed JSON; each hand-built
>   refused result above, through a fake runtime, in both the service and the panel helper.
> - **B25.4 (safety first; B9, B1):** an `escalated` result shows an escalation block (the level from an enum label and the
>   flagged turn id) and no card and no pre-brief. The engine's escalation `message` and `matched` terms appear nowhere:
>   not in the markup, not in the `/api/cards` response body, and not in the view object handed to the client panel (so
>   not in the page source either). *Instrument:* `cards-api.test.ts` "crisis window escalates before any provider call"
>   (a crisis turn through the demo runtime; the mock provider records zero calls) and `cards-ui.test.tsx`, with a unique
>   marker in `message` and in `matched` that the test searches for in the response body, the view object and the markup.
>   *Hostile:* level `crisis` and `concern`; a result that wrongly carries cards (none shown).
> - **B25.5 (refusals and failures leak nothing):** no consent (a student with no consent row, including a student id that
>   is not in the demo) gives 403 `consent_required`, label "Consent required", no card. A consent or fence loss during
>   the run (`ProviderAuthorizationRefusedError`, `StudentFencedError`) gives 403 `authorization_refused`, label "Access
>   refused". An engine `refused` result gives 403 `consent_required` and its `reason` is not echoed. No `liveCards` on the
>   runtime, an `AbortError`, an `AiUnavailableError`, or the `ai_unavailable` and `planner_failed` statuses give
>   `cards_unavailable` (503), label "Cards unavailable right now". An unknown error is rethrown (500) with no detail in the
>   body. No card in any of these. Nothing from a thrown error (message, stack, name) is in any response body. *Instrument:*
>   `cards-api.test.ts`, `cards-ui.test.tsx`. *Hostile:* a thrown error whose message holds a secret-looking string; an error
>   named `Error` with such a message; an unexpected `reason` string; a student id with markup.
> - **B25.6 (the screen writes no sentence; B1, B17):** every word the screen writes is a label or an enum label from
>   `apps/web/src/components/labels.ts`, in English and in Hindi. Each new label is at most 6 words, has no trailing `.` or
>   `!`, and `isScriptLike(label, "evidence")` is false. Each new Hindi value holds Devanagari; each new key is in both
>   dictionaries; the new enum groups (card type, escalation level, source kind) are covered the same way. Card prompts,
>   quotes, ids, transcript text and student and session ids are data, rendered escaped: no `dangerouslySetInnerHTML` in any
>   new or edited file. *Instrument:* the existing `ui.test.tsx` label and "no stray text" tests, unchanged and green, plus
>   `cards-ui.test.tsx` ("no stray text in en and hi" using the `textNodes()` pattern, "escapes card text", "new labels
>   exist in both dictionaries and hi is Devanagari"), plus `tsc --noEmit` (`HINDI_LABELS` is `satisfies Record<keyof typeof
>   LABELS, string>`). *Hostile:* a prompt of `<script>alert(1)</script>`; `"><img src=x onerror=alert(1)>` in a prompt, a
>   quote, a source id and the student id (none appears unescaped); a label added to English only (typecheck fails); a new
>   Hindi value without Devanagari (the test fails).
> - **B25.7 (no fake feedback):** there is no feedback route (`apps/web/src/app/api/cards/feedback/route.ts` does not
>   exist), no `submitCardFeedback` or `CardFeedback*` export in `apps/web/src`, no label whose key or text matches
>   `/feedback|useful|saved/i`, no thumbs control and no "saved" message; the panel markup has exactly one `<button` (refresh)
>   and one `<input` (the quiet toggle), with or without cards. *Instrument:* `cards-ui.test.tsx` "no feedback anywhere"
>   and a source grep over `apps/web/src`. (Card feedback is T-050; the engine refuses it.)
> - **B25.8 (quiet mode):** the quiet toggle sends `quiet: true`; the page never stores the setting and opens unticked.
>   With quiet on, only `check-in` cards are shown; the hidden count equals `suppressedByQuiet`; no hidden card text is on
>   screen. Dropped candidates are shown as a count only: no candidate text, reason or id from `dropped` is on screen.
>   *Instrument:* `cards-api.test.ts` "quiet request reaches the engine as quiet", `cards-ui.test.tsx`. *Hostile:* a
>   result whose `dropped[].text` and `dropped[].cardId` hold a unique marker (absent from the response body, the view
>   object and the markup); a quiet result holding non-check-in cards (refused, B25.3).
> - **B25.9 (data boundary; B8, B13, B21):** the screen runs only on the in-process demo runtime with synthetic ids
>   (`vc-synthetic-demo` tenant, `demo-student-*`). `createLiveRuntime` has no cards wiring, so live mode (`VC_WEB_MODE=live`)
>   answers 503 `cards_unavailable` and reads nothing. The new files make no network call to any other host: no `http://`
>   or `https://` literal, no `node:http`, `node:https` or `node:net` import, no `process.env` read, and the only `fetch`
>   is the panel's same-origin relative `/api/cards`. The `cards-api.test.ts` run passes with `MONGODB_URL` and every
>   provider key unset. In the real-browser run every request goes to the local origin. *Instrument:* `cards-api.test.ts`
>   ("live runtime has no cards path", "seed ids are synthetic"), a source grep over the six new files, and the browser
>   network log (`browser_network_requests`). *Hostile:* a request for a student id that is not in the demo (403, nothing
>   read).
> - **B25.10 (scope guard):** the build changes only these product files: new `apps/web/src/app/sessions/live/page.tsx`,
>   `apps/web/src/app/api/cards/route.ts`, `apps/web/src/components/CardsPanel.tsx`, `apps/web/src/server/cards-service.ts`,
>   `apps/web/tests/cards-api.test.ts`, `apps/web/tests/cards-ui.test.tsx`; edited `apps/web/demo/seed.ts`,
>   `apps/web/src/app/globals.css`, `apps/web/src/app/page.tsx`, `apps/web/src/components/labels.ts`,
>   `apps/web/src/server/contracts.ts`, `apps/web/src/server/runtime.ts`. *Instrument:* `git diff --name-only
>   9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` lists no path outside those 12
>   (so nothing under `packages/engine/src/cards/`, `apps/api/src/`, `apps/web/src/app/admin/`, `apps/web/tests/admin-*`, or
>   an existing test), and `git log 9256b85a..HEAD -- qa/contracts` lists only commits by the checker. A 13th file needs the
>   owner's say-so first.
> - **B25.11 (cache):** every `/api/cards` response, success and error, carries `cache-control: no-store`. *Instrument:*
>   `cards-api.test.ts` "route sets no-store" through `setRuntimeForTests`.
> - **B25.12 (personas, B17):** the manifest carries one walk line per counsellor persona (`gaurav-bhaiya`, `govt-teacher`,
>   `sapna-expert`, `gaurav-pm`, `jaipur-counsellor`, `school-counsellor`), naming the hops and the element on each, as in
>   `docs/features/counsellor-panel/spec.md`. The four policy personas are content-only and are not claimed. The browser
>   walk runs `/sessions/live` in demo mode in English and Hindi with console errors 0 (evidence under
>   `qa/evidence/browser-counsellor-panel-<date>/`). **[PROPOSED, HUMAN_GATE-REQUEST pending Umesh]** voice input for
>   `gaurav-bhaiya` is not provided by this unit (no voice capability exists in `apps/web`); it is recorded as a `medium`
>   persona finding with a Candidates row, and does not by itself block this unit's PASS. English data under Hindi labels
>   (the card and transcript text is not translated) is a recorded finding, not a label defect.
> - **B25.13 (the demo shows something, measured):** `GET /sessions/live` in demo mode returns the real engine graph's
>   result for the demo window: at least 1 verified card (a check-in or another type) and a pre-brief, and the three bad
>   demo candidates are dropped by the verifier and counted. The counts are measured at the commit under test and recorded
>   in the manifest; the 27 Sept counts are not a target. If the demo window escalates or yields no card under today's
>   engine, the builder changes the demo window in `seed.ts`, never the engine. *Instrument:* `cards-api.test.ts` "demo window
>   yields cards through the real graph".

Gates behind it: `qa/gates/counsellor-panel-voice-persona.md` (answered, see below), the plan verdicts in `qa/verdicts/` (APPROVE after commit 7c541308).

## What changed
Code head **60bc3423** on `wave/counsellor-panel`. The commits after it (the evidence commit 2a4ef0fb and the commit that adds this manifest, the stage log and TASKS.md) add documents only, no path under `apps packages mcp skills config scripts` (show with `git diff --stat 60bc3423..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml`, empty). Against base 9256b85a, outside `qa/`, `docs/` and `TASKS.md`: 12 files, +1500 / -2 (`git diff --stat 9256b85a..60bc3423 -- . ':!qa' ':!docs' ':!TASKS.md'`).

Code commits, in order:
- 8c79050b U1: the cards view contract (`CardsViewSchema`) and the new labels (B25.3, B25.4, B25.6).
- 61a32802 U2: the demo live-cards runtime over the real engine graph (B25.9, B25.13).
- 9b42aa9b U1 fix: labels follow the plan's wording table (B25.5 "Consent required", "Cards unavailable right now").
- 0ba1f9d8 U3: `POST /api/cards` service and route (B25.3, B25.4, B25.5, B25.8, B25.11).
- 9f58f279 U4: the `/sessions/live` page, the panel, the home link, the styles (B25.1, B25.2, B25.4, B25.6, B25.7, B25.8).
- 545e15a1 U4 fix: the duplicate language selector removed (the root layout already renders one).
- 60bc3423 review repair (a fresh read-only review, `qa/evidence/counsellor-panel/senior-review.md`, verdict Warning): latest request wins, Refresh keeps focus, a polite live region, tests for the panel's behaviour (P1 to P4 below). Only `CardsPanel.tsx` and `cards-ui.test.tsx` changed since the first tested commit e2c9e40a (the other ten files have the same blob ids on both).

Files (line counts against 9256b85a at 60bc3423; the B25.10 closed list of 12):
- NEW `apps/web/src/app/sessions/live/page.tsx` (+23), `apps/web/src/app/api/cards/route.ts` (+23), `apps/web/src/components/CardsPanel.tsx` (+320), `apps/web/src/server/cards-service.ts` (+79), `apps/web/tests/cards-api.test.ts` (+305, 18 tests), `apps/web/tests/cards-ui.test.tsx` (+499, 28 tests).
- EDIT `apps/web/demo/seed.ts` (+141), `apps/web/src/app/globals.css` (+6), `apps/web/src/app/page.tsx` (+6), `apps/web/src/components/labels.ts` (+47 / -1), `apps/web/src/server/contracts.ts` (+44 / -1), `apps/web/src/server/runtime.ts` (+7).
- Test files changed: `apps/web/tests/cards-api.test.ts` and `apps/web/tests/cards-ui.test.tsx`, both new. No existing test file was changed.
- The scope guard (B25.10), run at 60bc3423: `git diff --name-only 9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` lists exactly those 12 paths; `git log --oneline 9256b85a..HEAD -- qa/contracts` lists one commit, the checker's 8d8051a5. The maker (this unit) did not write or edit `qa/contracts/**`.

### The repair (review points P1 to P4), and which part is proved how
`createPanelController(load, sink)` in `apps/web/src/components/CardsPanel.tsx` now holds the panel's behaviour apart from React; the component calls only it. `refreshButtonProps(busy, hasRequest)` decides the button's attributes.
- **P1, latest request wins.** Every call takes a number; an answer that is not the latest neither shows a view nor ends the busy state; a load that throws ends as the unavailable state. Red first: yes (test fails on the old behaviour). Proved by TEST (controller, with controllable promises, older answer last and first, and a throwing load). By BROWSER only: that the real checkbox `onChange` calls the controller (tick then untick with a slowed first answer left 3 cards, hidden 0, box unticked).
- **P2, Refresh keeps keyboard focus.** The button never uses `disabled` while busy; it carries `aria-disabled`, and the controller ignores a press while a request is in flight. Red first: yes. Proved by TEST (`refreshButtonProps`, and `press()` ignored while in flight). By BROWSER only: `document.activeElement` stayed on the Refresh button while busy, and Enter, Enter, Space while busy sent one request in all.
- **P3, a polite live region.** The cards container is `<div aria-live="polite" data-testid="cards-live">`; no new visible word (B25.6). Red first: yes. Proved by TEST (markup). Not proved at all: that a screen reader announces it (none was run).
- **P4, the B25.8 test gap (the component's own onChange and refresh were never exercised).** No DOM test setup exists in `apps/web`, so none was added; the controller's `toggle` and `press` are tested for what they send (`quiet` true, then false, and Refresh re-sends the current value). Red first: no for this one test (it passed on the old-behaviour stub, which already sent the toggle's value); it is covered by mutant P4 instead. By BROWSER only: that the real checkbox and button are wired to the controller (request bodies recorded: `quiet` [true, false] on tick and untick).
- Test counts: cards-ui 22 to 28 tests; red-first run 28 tests, 23 pass, 5 fail (`qa/evidence/counsellor-panel/tdd-logs/red-repair-60bc342.txt`); after the change 28 of 28.

### Behaviour a reviewer should know
- **Design choices not settled by the contract or the plan (the build agent's, to be judged):** (1) the check-in card comes first through the engine's existing order, not through a sort in the panel (the panel keeps a stable order for the rest); (2) the quiet toggle is one checkbox that always opens unticked and is never stored; (3) the home link is a `<p>` above the thread list on `/`; (4) the Hindi labels follow the plan table (for example `सत्र से पहले का सार`, `कार्ड फिर लाएँ`, `शांत मोड`), unchecked by a Hindi reader. A fifth, from the repair: the busy state of the Refresh button is `aria-disabled`, not `disabled`, so the button stays focusable and clickable while busy, and the controller ignores the press.
- **The demo runtime** (`createDemoRuntime().liveCards(DEMO_LIVE_REQUEST)`): seeded synthetic data only (tenant `vc-synthetic-demo`, student `demo-student-5`, session `demo-live-session-1`), a fake database, a mock planner provider and a fake knowledge base; the real engine graph runs on it. The new files read no environment (`process.env`), contain no `http://` or `https://` literal and import no `node:http`, `node:https` or `node:net`; the only `fetch` is the panel's relative `/api/cards`. The `cards-api.test.ts` run passes with no database URL and no provider key set. No `.env` was read in any run, and no secret was set for the browser runs.
- **Live mode is closed.** `createLiveRuntime` has no cards wiring, so `VC_WEB_MODE=live` answers 503 `cards_unavailable` and reads nothing. The route has no sign-in, role or tenancy check, as its sibling non-admin routes have none (B25.9 says no login); only the in-process demo is reachable. This must change first if anyone ever wires live cards (see "Not done").
- **B25.13 measured at the tested commit** (asserted in `cards-api.test.ts` and seen in the browser on this head): status `ok`; 3 cards shown (check-in 100%, widen 80%, clarify 70%, each with at least one source); held back 2; hidden by quiet mode 0 (4 with quiet on); dropped as unverified 3 (`already_known`, `script_like`, `uncited`); pre-brief 3 known, 4 open, do-not-ask budget, course, destination. The demo window has a concern turn, so the check-in card is first and the window does not escalate.
- **Student data.** None. The mock provider records its calls; the crisis window test shows zero provider calls before escalation.

## Acceptance criteria and evidence
Tier: L (route floor: contracts; `node D:/ai_os/.claude/skills/maker/tools/tick.mjs --route 9256b85a..2a4ef0fb --root D:/vc/.worktrees/counsellor-panel` -> `{"floor":"L","dual":false,"rules_fired":[{"id":"contracts","path":"qa/contracts/counselling-engine.md","rule_text":"Ground truth `qa/contracts/` is never edited by the maker; feedback goes verbatim into `qa/feedback-inbox.md` for `/checker` to fold in."}]}`, exit 0)
Dual check: no (the route says dual false: the only rule that fired is the contracts floor, which the checker's own fold commit 8d8051a5 in the range triggers; no security, auth, tenancy, prod-write or student-data rule fired)
Persona walk: required (gaurav-bhaiya, govt-teacher, sapna-expert, gaurav-pm, jaipur-counsellor, school-counsellor; the four policy personas are content-only and not claimed)
Round: 1 (est 40 min)
SERIAL: one builder owned the web files because `CardsPanel.tsx`, `labels.ts`, `contracts.ts`, `cards-service.ts` and the two test files share the view schema and the labels; there was no second independent file set to give to another builder.
Final sha for every check below: 60bc3423 (code head; later commits add documents only).

Tests[B25.1]: apps/web/tests/cards-ui.test.tsx — "reference screen notice in en and hi; an unknown locale falls back to English" and "home page links to the live panel with a label" render the changed page, link and chips in en, hi and an unknown cookie; the browser run covers the real page
Tests[B25.2]: apps/web/tests/cards-ui.test.tsx — the card, sources-open, confidence 0.0 and 1.0, check-in-first, 10,000-character prompt and quote, counts and pre-brief tests render the changed panel markup
Tests[B25.3]: apps/web/tests/cards-api.test.ts, apps/web/tests/cards-ui.test.tsx — the api file drives the real route and service with every refused body and result; the ui file feeds the view schema and the panel helper directly (the 4-card cap)
Tests[B25.4]: apps/web/tests/cards-api.test.ts, apps/web/tests/cards-ui.test.tsx — the crisis window through the demo runtime with a unique marker in `message` and `matched`, searched in the body, the view object and the markup
Tests[B25.5]: apps/web/tests/cards-api.test.ts, apps/web/tests/cards-ui.test.tsx — each refusal and failure status through a fake runtime with a secret-looking error message, and the plain label per state in en and hi
Tests[B25.6]: apps/web/tests/cards-ui.test.tsx, apps/web/tests/ui.test.tsx — the new-label tests, "no stray text in en and hi", "escapes card text" and the live-region test (P3); the existing ui file holds the label and stray-text tests that must stay green
Tests[B25.7]: apps/web/tests/cards-ui.test.tsx — "no feedback anywhere": no route file, no feedback export, no label matching the pattern, one button and one input
Tests[B25.8]: apps/web/tests/cards-api.test.ts, apps/web/tests/cards-ui.test.tsx — the api file proves the quiet request reaches the engine as quiet; the ui file holds the quiet markup tests and the six controller tests added by the repair (P1 to P4)
Tests[B25.9]: apps/web/tests/cards-api.test.ts, apps/web/tests/cards-ui.test.tsx — seed ids synthetic, the live runtime has no cards path, the new server and UI files make no network call and read no environment, the demo path runs with no database URL and no key
Tests[B25.10]: none — a path guard, not a test: the two git commands run in the Pre-check line below
Tests[B25.11]: apps/web/tests/cards-api.test.ts — "route sets no-store on success and on every error path" through `setRuntimeForTests`
Tests[B25.12]: none — a human walk, not a test: the per-persona lines below and the real-browser run in `qa/evidence/browser-counsellor-panel-2026-11-22/`
Tests[B25.13]: apps/web/tests/cards-api.test.ts — "demo window yields cards through the real graph" measures the cards, the dropped count and the pre-brief at the commit under test
How the set was chosen: the files the diff touches (two new test files) plus the four existing web test files that read the edited `labels.ts`, `contracts.ts`, `runtime.ts`, `page.tsx` and `seed.ts` (`ui`, `api`, `session-api`, `new-session-ui`); no admin test and no other web test was run.

Pre-check[B25.1]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.2]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.3]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` -> exit 0, 18 of 18 pass, 0 failed, 0 skipped
Pre-check[B25.3]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.4]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` -> exit 0, 18 of 18 pass, 0 failed, 0 skipped
Pre-check[B25.4]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.5]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` -> exit 0, 18 of 18 pass, 0 failed, 0 skipped
Pre-check[B25.5]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.6]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.6]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/ui.test.tsx` -> exit 0, 22 of 22 pass, 0 failed, 0 skipped
Pre-check[B25.6]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsc --noEmit` -> exit 0, no output
Pre-check[B25.7]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.8]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` -> exit 0, 18 of 18 pass, 0 failed, 0 skipped
Pre-check[B25.8]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.9]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` -> exit 0, 18 of 18 pass, 0 failed, 0 skipped
Pre-check[B25.9]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` -> exit 0, 28 of 28 pass, 0 failed, 0 skipped
Pre-check[B25.10]: 60bc3423 `git diff --name-only 9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` -> exit 0, lists exactly the 12 files of B25.10; `git log --oneline 9256b85a..HEAD -- qa/contracts` lists one commit, the checker's 8d8051a5
Pre-check[B25.11]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` -> exit 0, 18 of 18 pass, 0 failed, 0 skipped
Pre-check[B25.12]: 60bc3423 `real browser run, see qa/evidence/browser-counsellor-panel-2026-11-22/ (files 01 to 08)` -> ok, en, quiet, hi and the repaired behaviours walked, console 0 errors and 0 warnings, every request to 127.0.0.1:3172
Pre-check[B25.13]: 60bc3423 `cd apps/web && timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` -> exit 0, 18 of 18 pass, 0 failed, 0 skipped
Also on 60bc3423, in the same lock hold: `tests/ui.test.tsx` 22 of 22, `tests/api.test.ts` 14 of 14, `tests/session-api.test.ts` 3 of 3, `tests/new-session-ui.test.tsx` 5 of 5, all exit 0 with 0 failed and 0 skipped. No skips. No full suite was run. Raw output: `qa/evidence/counsellor-panel/precheck-run-60bc342.txt`; per-clause record: `qa/evidence/counsellor-panel/precheck-60bc342.md`. The round ran inside one call of `scripts/vc-testlock.sh` (slot 0, free RAM 1.66 GB; the call waited about 58 minutes for the lock, which is blocked time, not test time).

### Falsification (one single-hunk edit per run, in the copy `D:/vc/.worktrees/cp-falsify`, never in this tree)
Full table with the exact edit text, test names and assertion messages: `qa/evidence/counsellor-panel/falsify-60bc342.md` (this head, 12 runs, all red) and `falsify-e2c9e40.md` (the first tested commit, M1 to M13). Rows for files whose blob is unchanged between e2c9e40a and 60bc3423 (M4, M5, M9, M11, M13: `cards-service.ts`, `runtime.ts`, `route.ts`, `seed.ts`, `cards-api.test.ts`) were not rerun; rows that touch `CardsPanel.tsx` or `cards-ui.test.tsx` were.

Falsify[B25.1]: M1, `CardsPanel.tsx` the reference-screen chip shows the title label -> cards-ui "reference screen notice in en and hi..." red: `AssertionError: en: Reference screen chip` (60bc3423)
Falsify[B25.2]: M2, `CardsPanel.tsx` `<details open>` becomes `<details>` -> cards-ui "sources are open without a click..." red: `Expected values to be strictly equal` (60bc3423)
Falsify[B25.3]: M3, `contracts.ts` `.max(MAX_VISIBLE_CARDS)` becomes `.max(4)` -> cards-ui "never renders more than three cards..." red: `AssertionError: no card at all` (60bc3423). Note: the first run of M3 against the cards-api test stayed green because the engine's own schema refuses 4 cards first; the view cap is proved by the cards-ui test only
Falsify[B25.4]: M4, `cards-service.ts` the escalated view also carries the engine `message` -> cards-api "escalation: level concern and crisis map through..." red: `ZodError: Unrecognized key(s) in object: 'message'` (e2c9e40a, file unchanged since)
Falsify[B25.5]: M5, `cards-service.ts` an engine `refused` result answers 503 instead of 403 -> cards-api "refused result becomes 403 consent_required..." red: `503 !== 403` (e2c9e40a, file unchanged since)
Falsify[B25.6]: M6, `labels.ts` the Hindi `cardSources` loses its Devanagari -> cards-ui "new labels exist in both dictionaries..." red: `hi.cardSources has no Devanagari`; P3, `CardsPanel.tsx` the cards container loses `aria-live` -> cards-ui "the cards container is a polite live region..." red: `and is a polite live region` (60bc3423)
Falsify[B25.7]: M7, new file `src/app/api/cards/feedback/route.ts` -> cards-ui "no feedback anywhere" red: `no feedback route` (60bc3423)
Falsify[B25.8]: M8, `CardsPanel.tsx` `useState(false)` becomes `useState(true)` for the quiet toggle -> red `the page opens unticked even if the request said quiet`; P1, remove `if (id !== latest) return;` -> red `only the latest request's view is ever shown`; P2a, `disabled: !hasRequest` becomes `disabled: busy || !hasRequest` -> red `busy must not set disabled`; P2b, `return inFlight ? Promise.resolve() : run(quiet);` becomes `return run(quiet);` -> red `no second request while one is in flight`; P4, `return run(next);` becomes `return run(true);` -> red `unticking sends quiet: false` (all 60bc3423, cards-ui)
Falsify[B25.9]: M9, `runtime.ts` the live runtime gets a `liveCards` -> cards-api "live runtime has no cards path" red: `createLiveRuntime wires no cards` (e2c9e40a, file unchanged since)
Falsify[B25.10]: M10, a 13th product file `apps/web/src/extra.ts` committed in the copy -> the guard lists it, red (60bc3423)
Falsify[B25.11]: M11, `route.ts` the success response drops its `no-store` header -> cards-api "route sets no-store on success and on every error path" red: `null !== 'no-store'` (e2c9e40a, file unchanged since)
Falsify[B25.12]: none, no automated instrument. B25.12 is the persona walk and the browser run below, never a pass by mutant
Falsify[B25.13]: M13, `seed.ts` the demo window's concern turn becomes a crisis turn -> cards-api "demo window yields cards through the real graph" red: `the demo window is not escalated or refused` (e2c9e40a, file unchanged since)

mutant-cap-raise: 17 distinct mutants (M1 to M11 and M13 on the first tested commit, then P1, P2a, P2b, P3 and P4 added for the repair; 12 of them re-run on 60bc3423), the cap at tier L is 10. Cause: the build brief asked for one mutant per contract clause (13 clauses, 12 with an instrument), and the repair added one mutant per review point on top. This is the maker's process choice, recorded here, not a product claim.

## Capability coverage
| Capability (clause) | Named check | Falsifying edit (single hunk, single file) | Result |
|---|---|---|---|
| B25.1 entry link and the two chips, en and hi, unknown locale falls back to English | cards-ui "reference screen notice in en and hi; an unknown locale falls back to English", "home page links to the live panel with a label"; browser files 01, 02, 04 | M1: `CardsPanel.tsx` chip shows the title label | red |
| B25.2 at most 3 cards, type, prompt, confidence, sources open, check-in first, pre-brief, counts | cards-ui "card shows type, prompt, confidence and sources...", "sources are open without a click...", "check-in card comes first...", "a 10,000-character single word..." | M2: `CardsPanel.tsx` `<details open>` becomes `<details>` | red |
| B25.3 view cap of 3 (never cut a 4-card result to 3) | M3 names the cards-ui test "never renders more than three cards: a 4-card result shows the unavailable state, not a cut-down list" as the one that proves the view cap | M3: `contracts.ts` `.max(MAX_VISIBLE_CARDS)` becomes `.max(4)` | red (cards-ui only; against cards-api it stayed green, see above) |
| B25.3 typed boundaries, 400 on a bad body, fail closed | cards-api "rejects a body the engine schema refuses", "route: malformed JSON is 400", "refuses a result that fails the view schema" | none run on this clause beyond M3 | UNVERIFIED by a mutant (the cards-api cases pass; no mutant of the 400 path was run) |
| B25.4 escalation shows level and turn id only | cards-api "crisis window escalates before any provider call...", "escalation: level concern and crisis map through..." | M4: `cards-service.ts` the escalated view also carries `message` | red (on e2c9e40a, file unchanged) |
| B25.5 refusals and failures leak nothing | cards-api "403 consent required...", "403 access refused...", "503 when cards are unavailable...", "an unknown error is rethrown (500)..." | M5: `cards-service.ts` a `refused` result answers 503 | red (on e2c9e40a, file unchanged) |
| B25.6 no sentence written, labels in both dictionaries, Hindi is Devanagari | cards-ui "new labels exist in both dictionaries and hi is Devanagari", "no stray text in en and hi", "escapes card text..." | M6: `labels.ts` Hindi `cardSources` loses Devanagari | red |
| B25.6 / P3 polite live region, no new visible word | cards-ui "the cards container is a polite live region and the page gains no visible word for it" | P3: `CardsPanel.tsx` loses `aria-live` | red. The screen-reader announcement itself: not run |
| B25.7 no feedback route, label, control | cards-ui "no feedback anywhere" | M7: a file `src/app/api/cards/feedback/route.ts` | red |
| B25.8 quiet mode opens unticked | cards-ui "quiet mode: opens unticked, sends quiet, shows check-ins and a hidden count only" | M8: `useState(false)` becomes `useState(true)` | red |
| B25.8 / P4 the toggle sends `quiet` true, then false, and Refresh re-sends the current value | cards-ui "quiet toggle sends quiet true then false..." (controller). That the real `onChange` and `onClick` call the controller: browser only | P4: `return run(next);` becomes `return run(true);` | red (controller). Wiring: browser only |
| B25.8 / P1 latest request wins | cards-ui "latest request wins..." and "a load that throws ends as the unavailable state..." (controller). The real checkbox with a slowed first answer: browser only | P1: remove `if (id !== latest) return;` | red (controller). Real checkbox: browser only |
| B25.8 / P2 Refresh keeps focus, ignored while in flight | cards-ui "the Refresh button is never `disabled` while busy (focus stays)..." and "Refresh is ignored while a request is in flight..." (controller and props). Where focus sits: browser only | P2a: `disabled: busy \|\| !hasRequest`; P2b: `press()` no longer ignores a press in flight | red, both. Focus: browser only |
| B25.9 data boundary, synthetic ids, live mode closed, no network call, no env read | cards-api "seed ids are synthetic", "live runtime has no cards path", "data boundary: the new server files make no network call and read no environment", "the demo path runs with no database URL and no provider key set"; cards-ui "the new UI files make no call to another host"; browser file 06 | M9: `runtime.ts` the live runtime gets a `liveCards` | red (on e2c9e40a, file unchanged) |
| B25.10 scope guard | the two git commands in the Pre-check line | M10: a 13th product file | red (guard) |
| B25.11 no-store on every response | cards-api "route sets no-store on success and on every error path" | M11: `route.ts` success response drops `no-store` | red (on e2c9e40a, file unchanged) |
| B25.12 persona walk and browser run | the per-persona lines below and the browser files 01 to 08 | none (no instrument; never a pass by mutant) | NO INSTRUMENT: the browser walk is the evidence, judged by the checker |
| B25.13 the demo shows something | cards-api "demo window yields cards through the real graph" | M13: `seed.ts` the concern turn becomes a crisis turn | red (on e2c9e40a, file unchanged) |

## Persona walk lines (B25.12; the build agent's own browser run, the personas from `qa/adapter.json` and `docs/features/counsellor-panel/spec.md`)
Voice for `gaurav-bhaiya`: the gate `qa/gates/counsellor-panel-voice-persona.md` is **answered** (Umesh, chat 2026-11-22, commit de3ce5c7, with the inbox entry in `qa/feedback-inbox.md`): "haan voice wala medium finding chalega?", read by the maker as yes. This unit provides no voice input (`apps/web` has no voice capability); it is recorded as a `medium` persona finding with a Candidates row (the checker's). B25.12's `[PROPOSED, HUMAN_GATE-REQUEST pending Umesh]` mark is for the checker to settle; the build agent did not touch the contract.
One browser, one operator (the build agent), `next dev --webpack`, demo mode. All files below are in `qa/evidence/browser-counsellor-panel-2026-11-22/`. "Walked" means done in the browser; "by test" means only a test renders it; "not walked" means neither.
- **gaurav-bhaiya (hi).** Hop 1, the language select to हिन्दी: walked on `/sessions/live` (`04-live-hi.snapshot.md`, `07-live-hi-after-repair.png`), not on `/`. Hop 2, the link `लाइव कार्ड पैनल खोलें` on `/` in Hindi: not walked in the browser (the Hindi label is checked by the dictionary test only). Hop 3, the chips `संदर्भ स्क्रीन` and `काल्पनिक डेमो डेटा`: seen. Hop 4, the cards: seen a kind (`हालचाल`), `100%` and the engine's English sentence under the Hindi label. Hop 5, the button `कार्ड फिर लाएँ`: pressed by click and by keyboard Enter, one request, no typing (`08-repair-walk.json`). Voice: not provided (finding above). English data under Hindi labels: seen (finding, not a label defect).
- **govt-teacher (hi).** Hops 1 and 2 on `/`: not walked in the browser (as above). Hop 3, the cards with Sources already open: seen, the quote is on screen with no click (`04-live-hi.snapshot.md`). Hop 4, `कार्ड फिर लाएँ`: walked (above). The one button and the one checkbox are the only controls: by test (B25.7). The page opens unticked: seen on load (`08-repair-walk.json`, `quietChecked` false).
- **sapna-expert.** Hop 1, the link on `/`: walked (`01-home-en.png`). Hop 2, the chips "Reference screen" and "Synthetic demo data": seen (`02-live-en.snapshot.md`). Hop 3, the card list with type, prompt and confidence: seen, 3 cards. Hop 4, Sources under each card: open, a transcript source with its quote seen. Negative path (a profile or knowledge-base source shows a kind and an id only, no fact): by test only; not singled out in the browser.
- **gaurav-pm.** Hop 1 link: walked. Hop 2, the pre-brief with three lists: seen (3 known, 4 open, 3 do-not-ask). Hop 3, the card type chip: seen (Check in, Widen, Clarify). Hop 4, Sources: seen. Hop 5, the checkbox "Quiet mode" then "Refresh cards": walked (`03-live-en-quiet.snapshot.md`: a check-in card only, hidden count 4).
- **jaipur-counsellor.** Hop 1 link: walked. Hop 2, the card list of at most 3: seen, exactly 3. Hop 3, "Refresh cards": walked by click and keyboard. Negative path (no card at all, "No cards yet" with the three counts): by test only, not in the browser.
- **school-counsellor.** Hop 1 link: walked. Hop 2, the pre-brief "Already known": seen (3 facts from the profile). Hop 3, Sources on a card: seen. Negative path (a student with no history shows headings only): by test only; the resolution of a profile source id to its fact is not provided (Q2).
- **Escalation, 403 and 503 blocks for all six:** by test only (the cards-ui error-state and escalation tests render them from hand-built views). The spec asks for a browser walk through a fake runtime; this was NOT done, because the demo runtime returns cards.
- **The four policy personas** (`uk-counsellor`, `us-counselor`, `au-agent`, `ca-consultant`): content only, not walked, not claimed.

## Not done, stated plainly
- **Real counsellors and real students:** not measured; no real or live data was read; live mode is closed (503).
- **Voice input for `gaurav-bhaiya`:** not provided; a `medium` finding with a Candidates row, for the checker.
- **Hindi wording:** not read by a Hindi reader. Card prompts, quotes, pre-brief items and the transcript stay English under Hindi labels.
- **A screen reader:** no announcement of the live region was run. The B25.12 browser walk was one operator in one browser, no phone width.
- **Later items from the review (recorded, not built):** a visible loading label (B25.6 forbids a new sentence without a label key, so it needs a label); `issuesOf` in `cards-service.ts` is the third copy (`approval-service.ts`, `session-service.ts` hold the others) and merging them means editing files outside the B25.10 list, which needs the owner's say-so; `invalid.issues` can echo a caller's unrecognised key name (rendered escaped, never sent by the panel); there is no request body size cap and no per-turn text limit in the engine schema (low risk in demo mode); and the condition that **authentication and tenancy must come first if live cards are ever wired into the live runtime**.
- **Evidence folder:** the contract names `qa/evidence/browser-counsellor-panel-<date>/`; the build brief first said `qa/evidence/counsellor-panel/`. The browser files were moved (git mv) to the contract's folder and the references fixed; the precheck, falsification and review files stay in `qa/evidence/counsellor-panel/`.
- **Timing:** the first browser walk timed out on the first compile (about 90 s), and the first repair walk ran while the route was still compiling and the machine was loaded (answers up to about 5 s); the numbers used are from the second run, which waited for the busy state to end.
- **No full suite, no browser run beyond `/sessions/live` and `/`, no push, no merge, no deploy.**
- **Data-boundary check** (`python D:/ai_os/.claude/skills/_shared_validation/data_boundary.py D:/vc/.worktrees/counsellor-panel`, run unpiped into a scratch file, at 2a4ef0fb plus the then-uncommitted manifest, stage log and TASKS.md, about 22:00): 118 flagged on the tree, 0 added by this unit (the flagged list was compared with the 49 paths this unit changed: `git diff --name-only 9256b85a..HEAD` plus the manifest, the stage log and TASKS.md; the same 118 as in an earlier run before the manifest existed). Compared path by path: the flagged paths (backslashes turned into forward slashes, the root stripped, sorted) against `git diff --name-only 9256b85a..HEAD` (sorted), with `comm -12`. Before trusting the 0, one path of each list in the same form: flagged `qa/briefs/int-22nov-6c.md`, changed `apps/web/src/app/sessions/live/page.tsx`. The check still exits non-zero for the tree as a whole (a tree-wide, already-existing condition: the safe-domains question for Umesh); this unit added none.
- **Leftovers, not deleted:** `D:/vc/.worktrees/cp-falsify` (detached at 60bc3423, clean, with its own node_modules); `apps/web/.next` and the bound tree's node_modules (gitignored); files under `.playwright-mcp`; the build agent's logs and scripts in the session scratchpad. The dev server (port 3172) is stopped and the browser is closed.

## Asks for the checker (outcome, not construction)
1. Start the app yourself: `pnpm -C D:/vc/.worktrees/counsellor-panel/apps/web exec next dev --webpack --port 3172 --hostname 127.0.0.1` (demo mode is the default when `VC_WEB_MODE` is unset; no `.env` is needed and none should be read). The first page compile takes about 90 s and `/api/cards` compiles on its first POST (about 20 s), so wait for it before timing anything. Open `http://127.0.0.1:3172/` then `/sessions/live`, in English and in Hindi, and read the console (expect 0 errors and 0 warnings) and the network (every request to 127.0.0.1:3172).
2. Prove B25.8 and the repair in the browser, not by reading the controller: tick then untick Quiet mode with the first `/api/cards` answer slowed (a route handler that delays the first POST) and check the screen shows what the unticked box says (3 cards, hidden 0); press Refresh with the keyboard and check `document.activeElement` stays on the button and that Enter or Space while busy sends no second request; check the button never carries the `disabled` attribute while busy.
3. Hostile bodies against `POST /api/cards` (all in the tests, run your own): `{}`, `turns: []`, an extra key, a bare string, duplicate `turnId`s, 201 turns, `null`, malformed JSON; every response must carry `cache-control: no-store`.
4. Hostile data: a card prompt of 10,000 characters with no space, a 10,000-character quote, `<script>alert(1)</script>` and `"><img src=x onerror=alert(1)>` in a prompt, a quote, a source id and the student id; confirm nothing renders unescaped.
5. B25.4 leak: with a crisis turn through the demo runtime, search the response body, the view object and the page source for the engine's `message` and `matched` terms.
6. B25.13: run the measurement yourself at the commit you check and compare with the figures above (3 shown, 2 held, 3 dropped, hidden 0, or 4 with quiet on).
7. Persona lines (B25.12): decide whether each line above is enough, and whether the "by test only" and "not walked" parts need a browser walk before PASS; settle the `[PROPOSED]` mark and the Candidates row for voice.
8. Weak spots to look at first: the mutants are the build agent's own; M3 stayed green once against the wrong test (see above); the 400 path of the route has no mutant of its own; the real `onChange` and `onClick` wiring is browser-only; no screen reader; the Hindi labels were not read by a Hindi speaker.
9. Machine rules: free memory is under 2 GB and the test lock allows one job at a time on this machine; put all your test files in ONE call of `scripts/vc-testlock.sh`; long lock waits are normal (the build's final round waited about 58 minutes) and are blocked time. Reuse the pre-check results above where their identity holds (the blob ids of the unchanged files are in `precheck-60bc342.md`). Delete nothing outside your own throwaway copy.

## Metrics
Metrics: start=2026-11-22T17:58:32+05:30 end=2026-11-22T21:53:52+05:30 builder_min=unavailable check_min=unavailable wall_min=235 agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=3 mutations=17 cycle=0 policy=proportional-verification/2026-11-22.19 tokens=unavailable
Start is the commit time of the gate answer (de3ce5c7), the last commit before the build; end is the clock when this manifest was written. wall_min is end minus start, including the lock waits (the final round alone waited about 58 minutes; earlier waits were not timed). Builder and agent minutes and tokens were not measured. The three repeat runs: the void first falsification hold, the M3 rerun, and one red run killed because a new test hung on a stub (the test was fixed).
Sessions: bc92182c-0fa9-4f91-ab58-ed580a3c8ff8
