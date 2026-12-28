# Spec: counsellor-panel (DRAFT, 2026-11-22)

**Originator:** Umesh. **Date:** 2026-11-22. **Status:** draft, plan approval not yet given. Task T-072. Intent: `docs/features/counsellor-panel/intent.md`. Build order and files: `docs/features/counsellor-panel/plan.md`.

Facts used here were read at `9256b85a`:
- Engine result: `packages/engine/src/cards/schemas.ts:117-143` (`LiveCardsResultSchema`; `MAX_VISIBLE_CARDS` is 3). The escalation shape is `packages/engine/src/scribe/schemas.ts:60-66` (`{type, level: "concern"|"crisis", message, matched, turnId}`).
- Engine entry points: `runLiveCards` (`packages/engine/src/cards/graph.ts:275`). Errors: `ProviderAuthorizationRefusedError` when the database is not tenant-scoped (`graph.ts:80-83`) and after a consent or fence loss mid-run.
- API mirror: `apps/api/src/server.ts:491-551` and the error map at `:736-760`.
- Web today: `apps/web/src/components/labels.ts` (`LABELS` :10, `HINDI_LABELS` :86, `EN_ENUMS` :152, `HI_ENUMS` :159), `ApprovalScreen.tsx` (`useUiLocale` :37, `UiLabel` :61, `LocaleSelector` :66), `apps/web/demo/seed.ts` (`createDemoRuntime` :179), `apps/web/src/server/runtime.ts` (`resolveMode` :33-35, `createLiveRuntime` :36).

## Requirements

Each behaviour has a proving test (name in `plan.md`, file under `apps/web/tests/`) and hostile variants. A test that only checks a mock was called does not prove a behaviour. Each row names the visible outcome.

| id | behaviour | proving test | hostile variants |
|---|---|---|---|
| CP-1 | `POST /api/cards` parses the body with the engine's `LiveCardsInputSchema` (re-exported as `CardsRequestSchema`) and answers 400 `invalid` for a body that fails it. The route never calls the engine on a bad body. | `cards-api.test.ts`: "rejects a body the engine schema refuses" | `{}`, `turns: []`, one extra key, a bare string body, duplicate `turnId`s, 201 turns, `null`, malformed JSON (400, never a 500). |
| CP-2 (B25.3) | Fail closed, never cut. A result that fails `CardsViewSchema` is refused: the service answers 503 `cards_unavailable` and the panel shows the unavailable state, with no card and nothing of the failed result in the body. Refused results: 4 cards; a card with no source; a card whose prompt is script-like by the shared `CardSchema` B1 refine; a quiet result holding a non-check-in card (CP-6); `droppedCount` different from `dropped.length`. The panel never truncates a 4-card result to 3. | `cards-api.test.ts`: "refused results give 503 cards_unavailable"; `cards-ui.test.tsx`: "never renders more than three cards" (a 4-card view shows the unavailable state, no cut) | Each hand-built refused result above through a fake runtime, in both the service and the panel helper. |
| CP-3 | Each card shows its type label, its prompt, its confidence (the `.conf` meter and `NN%`) and every source. A transcript source shows its quote when the engine returned one. A profile or knowledge base source shows its kind label and its id only. | `cards-ui.test.tsx`: "card shows type, prompt, confidence and sources" | A card with 0.0 and 1.0 confidence; a source with no quote; a prompt with `<script>` (rendered escaped, see CP-11). |
| CP-4 | Sources are visible without a click: the sources block is open on first render (`<details open>`), not collapsed. | `cards-ui.test.tsx`: "sources are open without a click" | A card with three sources (all three present in the static markup). |
| CP-5 (B25.2) | The panel renders a `check-in` card first, whatever the order of the result (stable order for the other cards). It does not rely on the engine's order. | `cards-ui.test.tsx`: "check-in card comes first" | A hand-built result with the check-in last (the check-in is first in the markup, the other cards keep their order); a result with no check-in (order unchanged). |
| CP-6 | Quiet mode: the request carries `quiet: true`. Only the check-in card is shown. The hidden count equals `suppressedByQuiet` and no hidden card text is on screen. The page never stores the setting and opens unticked. A quiet result that holds a non-check-in card is refused (CP-2): 503 `cards_unavailable`, not shown. | `cards-api.test.ts`: "quiet request reaches the engine as quiet"; `cards-ui.test.tsx`: "quiet mode shows check-in and a count only" | A quiet result carrying non-check-in cards (refused, in both the service and the panel helper; the cards are not rendered); a result whose `dropped[].text` and `dropped[].cardId` hold a unique marker (absent from the response body, the view object and the markup); the checkbox is `checked` in markup when quiet. |
| CP-7 | An `escalated` result shows an escalation block (level from a label, the flagged turn id) and no cards, no pre-brief. The engine's `message` and `matched` appear nowhere: not in the markup, not in the `/api/cards` response body, and not in the view object handed to the client panel (the `escalated` view carries only `level` and `turnId`, so they are not in the page source either). | `cards-api.test.ts`: "crisis window escalates before any provider call" (outcome test through the demo runtime with a crisis turn whose text the builder reads from `packages/engine/tests/cards-graph.test.ts:26` (`CRISIS_TEXT`, a local constant there, not exported; the web test holds its own copy of that sentence), asserting the mock provider saw no call, as `cards-graph.test.ts:113-120` does); "escalation view and body hold no message or matched marker" (a unique marker in `message` and in `matched`, searched in the response body and the view object); `cards-ui.test.tsx`: "escalation shows level and turn, no cards, and no marker in the view object, props or markup" | `level: "crisis"` and `"concern"`; a result that wrongly carries cards (none shown). |
| CP-8 | No consent: 403 `consent_required`, label "Consent required", no card. Consent or fence lost mid-run: 403 `authorization_refused`, label "Access refused", no card. Nothing from the thrown error (message, stack) is in the response. | `cards-api.test.ts`: "403 consent required for a student with no consent"; "403 access refused for authorization errors" | Fake runtime throwing a `ProviderAuthorizationRefusedError` and a `StudentFencedError` whose message holds a secret-looking string (absent from the response body). |
| CP-9 | The engine `refused` status maps to 403 `consent_required`. | `cards-api.test.ts`: "refused result becomes 403 consent_required" | A `refused` result with an unexpected `reason` string (not echoed). |
| CP-10 | Cards unavailable: no `liveCards` on the runtime, an `AbortError`, or an `AiUnavailableError` gives 503 `cards_unavailable`. The `ai_unavailable` and `planner_failed` statuses show the same plain label. No card is shown. Unknown errors are rethrown (500, no body detail). | `cards-api.test.ts`: "503 when cards are unavailable"; `cards-ui.test.tsx`: "planner statuses show the plain unavailable label" | A runtime with no `liveCards` (this is live mode, CP-16); an error named `Error` with a message that holds a secret-looking string (never in the body). |
| CP-11 | Every text node on the panel is a label, an enum label, or data (card prompt, quote, id, transcript text, student id, session id). No stray text, in English and in Hindi. Card text is rendered escaped. | `cards-ui.test.tsx`: "no stray text in en and hi" (the `textNodes()` pattern at `ui.test.tsx:215-240`); "escapes card text" | A prompt of `<script>alert(1)</script>` and `"><img src=x onerror=...>`; empty cards list; empty pre-brief. |
| CP-12 | B1 on labels: the new labels, in English and Hindi, are at most 6 words, do not end in `.` or `!`, and `isScriptLike(label, "evidence")` is false (`ui.test.tsx:99-128, 207-213` apply to every key automatically). Every Hindi value contains Devanagari. The new enum groups (card type, escalation level, source kind) are covered the same way. | existing `ui.test.tsx` label tests (unchanged, must stay green) plus `cards-ui.test.tsx`: "new labels exist in both dictionaries and hi is Devanagari" | A label added only to English (typecheck fails, `HINDI_LABELS` is `satisfies Record<keyof typeof LABELS, string>`). |
| CP-13 | Card feedback (changed 28 Dec, freeze feature 9 / T-050; was "no feedback"): the route `apps/web/src/app/api/cards/feedback/route.ts` exists; each card has two thumb buttons with `aria-pressed` only when the server has a counsellor identity; nothing is pressed or says "saved" until the server confirmed; a failed save says so; the only other controls are one refresh button and one quiet toggle. | `cards-ui.test.tsx`: "thumbs, not fake feedback"; `cards-feedback.test.tsx` | The panel at rest (nothing pressed, no saved text); a failed save (no saved text). |
| CP-14 | The reference-screen notice ("Reference screen" and "Synthetic demo data" chips) shows in both locales, from labels. | `cards-ui.test.tsx`: "reference screen notice in en and hi" | Locale `hi` with an unknown cookie value (falls back to `en` via `normalizeUiLocale`). |
| CP-15 | The pre-brief shows three headings (already known, still open, do not ask) from `result.preBrief`, and an empty list is fine (heading only). | `cards-ui.test.tsx`: "pre-brief shows three sections" | All three lists empty; a fact with a long value. |
| CP-16 | Demo data only: `createLiveRuntime` in `runtime.ts` has no cards wiring (so live mode gets 503 `cards_unavailable`), the seed's ids are synthetic (`vc-synthetic-demo` tenant, `demo-student-*`), and the new files make no network call to any other host (B25.9). | `cards-api.test.ts`: "live runtime has no cards path" (source guard on `runtime.ts` plus a service call with a runtime lacking `liveCards`); "seed ids are synthetic" | A source grep over the six new files: no `http://` or `https://` literal, no `node:http`, `node:https` or `node:net` import, no `process.env` read; the only `fetch` is the panel's same-origin relative `/api/cards` (the Refresh button posts to it); the `cards-api.test.ts` run passes with `MONGODB_URL` and every provider key unset; in the real-browser run the network log (`browser_network_requests`) shows only local-origin requests; a student id that is not in the demo gets 403 and nothing is read. |
| CP-17 | Dropped candidates never appear on screen. Only `droppedCount` shows, as a number. The `dropped` array (reasons and candidate text) is not rendered. | `cards-ui.test.tsx`: "dropped candidates are counted, never shown" | A result whose `dropped[].text` is a unique marker string (absent from the markup). |
| CP-18 | The `/api/cards` route answers `cache-control: no-store`. | `cards-api.test.ts`: "route sets no-store" via `setRuntimeForTests` | Success and error paths both carry the header. |
| CP-19 | The home page links to `/sessions/live` with a label from the labels file (`liveLinkHome`), in both locales, `data-testid="live-cards-link"`. | `cards-ui.test.tsx`: "home page links to the live panel" (renders the page element, as `ui.test.tsx` does for other pages if a precedent exists, otherwise a source guard), plus the browser proof in `plan.md` | The link in `hi`. |
| CP-20 | Counts: held, hidden by quiet mode and dropped as unverified are shown as numbers with labels (`card-counts`, `count-held`, `count-suppressed`, `count-dropped`). | `cards-ui.test.tsx`: "counts shown from the result" | Zero for all three; large numbers. |
| CP-21 | The demo window really produces cards under today's engine: `GET /sessions/live` in demo mode returns up to 3 cards and a pre-brief, and the demo concern turn leads to a check-in or an escalation, as measured. The builder records the measured counts in the manifest. The numbers of 27 Sept (held 2, dropped 3, suppressed 4) are not a target. | `cards-api.test.ts`: "demo window yields cards through the real graph" | The demo planner's three bad candidates are dropped by the verifier (counted, never shown). |

## Navigation flow per user type

The panel has one route, `/sessions/live`, and one entry, the home page `/` (heading "Session approval", link "Open the live cards panel"). Elements below are the real ones (labels from `labels.ts`; the new ones are in `plan.md`). The language select is `data-testid="ui-locale"`, mounted in the layout, with options English and हिन्दी. The page is the same for every type. What differs is what each type needs to understand and where each blocks.

Common hops on every walk: (1) open `/`, (2) the language select, (3) the link "Open the live cards panel", (4) the page `/sessions/live`.

### sapna-expert
Language, literacy, device: not stated. Goal: judge whether what VC suggests is as good as the benchmark counsellor's.
Entry: `/`.

| hop | element | must understand |
|---|---|---|
| 1 | link "Open the live cards panel" | this opens a live window with suggestions |
| 2 | chips "Reference screen", "Synthetic demo data" | this is a test screen on invented data, not a product |
| 3 | the card list | each card is one suggestion with its type, its prompt and how sure the engine is |
| 4 | open Sources under each card | which turn or fact the suggestion rests on |

Goal reached: she reads three cards and their sources and judges them. Must-understand line: a card without a source is a defect, not a style. Negative path: the profile and knowledge base sources show a kind and an id but no fact (Q2 in `intent.md`), so she cannot see which fact a card cites. The screen shows the id and nothing more.

### gaurav-pm
Language, literacy, device: not stated. Goal: run a good session with VC as a sounding board. Blocks on jargon and on a suggestion with no "why".
Entry: `/`.

| hop | element | must understand |
|---|---|---|
| 1 | link "Open the live cards panel" | opens the live window |
| 2 | "Pre-brief" with three lists | what the system already knows, what is still open, what not to ask |
| 3 | the card type chip | Widen, Challenge, Clarify, Compare, Evidence, Check in are kinds of suggestion |
| 4 | Sources | the "why" is the quote or the source id |
| 5 | checkbox "Quiet mode" then button "Refresh cards" | quiet mode asks for the concern check-in only |

Goal reached: he sees what is known, a card, and why. Must-understand line: the counts (held back, hidden by quiet mode, dropped as unverified) say how many were not shown, they are not errors. Negative path: with quiet mode on, a normal window shows only a check-in or "No cards yet" and the hidden count. He must read "Hidden by quiet mode" to see that the rest were held, not lost.

### gaurav-bhaiya
Language `hi`. Understands and speaks Hindi, cannot read English, cannot write. Device: not stated. Goal: finish every flow in Hindi and by voice. Blocks on any typing and on English-only screens.
Entry: `/`, and the language select (hop 1) first.

| hop | element | must understand |
|---|---|---|
| 1 | language select, choose हिन्दी | the whole page switches to Hindi |
| 2 | link "लाइव कार्ड पैनल खोलें" | opens the live panel |
| 3 | chips "संदर्भ स्क्रीन", "काल्पनिक डेमो डेटा" | this is a test screen on invented data |
| 4 | the cards | each card has a kind, a sentence from the engine and a percent |
| 5 | button "कार्ड फिर लाएँ" | fetches the cards again; no typing needed |

Goal reached in Hindi: yes for reading and tapping. Voice: not provided (PARKED, Q1). Must-understand line: card sentences and quotes come from the engine and the demo window as they are, in the language they were written in. Negative path: the demo transcript and the card prompts are English, so a reader of Hindi only sees English data under Hindi labels. The screen does not translate data. The checker logs this as a finding (the persona's English blocker applies to data text), not a defect in the labels.

### jaipur-counsellor
Language, literacy, device: not stated. Goal (docs): approve the scribe's facts quickly. For this screen, the goal is to see and use suggestions during a session. Blocks on unclear labels and long review lists.
Entry: `/`.

| hop | element | must understand |
|---|---|---|
| 1 | link "Open the live cards panel" | opens the live window |
| 2 | the card list (at most 3) | a short list, never a long one |
| 3 | button "Refresh cards" | get the next suggestions |

Goal reached: three cards or fewer, each with its confidence. Must-understand line: the list is capped at three so it never grows into a review list. Negative path: no card at all ("No cards yet" with the three counts). The screen says so in words and shows no empty frame.

### school-counsellor
Language, literacy, device: not stated. Goal (docs): the student's profile across sessions. Blocks on missing history and on nothing to cite.
Entry: `/`.

| hop | element | must understand |
|---|---|---|
| 1 | link "Open the live cards panel" | opens the live window |
| 2 | "Pre-brief", "Already known" | what earlier sessions left in the profile |
| 3 | Sources on a card | the transcript turn or profile id the card rests on |

Goal reached in part: the pre-brief shows what is known across sessions. Must-understand line: "Already known" lists facts from the profile, "Still open" lists what is missing. Negative path: a student with no history shows empty lists with headings only, and the screen does not make up history. The resolution of a profile source id to its fact is not provided (Q2).

### govt-teacher
Language `hi`. First laptop, Hindi-first. Literacy: not stated. Goal: use it unaided. Blocks on any hidden step.
Entry: `/`, then the language select.

| hop | element | must understand |
|---|---|---|
| 1 | language select, choose हिन्दी | the page switches |
| 2 | link "लाइव कार्ड पैनल खोलें" | opens the live panel |
| 3 | the cards with Sources already open | nothing has to be clicked to see why |
| 4 | button "कार्ड फिर लाएँ" | fetch again |

Goal reached: yes, with no hidden step (the sources are open, CP-4). Must-understand line: the one button and the one checkbox are the only controls. Negative path: the page opens with the quiet checkbox ticked from an old state. The page never stores the setting (it resets to unticked on load), so the first view is never a reduced one.

### Policy personas (uk-counsellor, us-counselor, au-agent, ca-consultant)
Content only (docs). The panel composes no advice, so these types are not walked for navigation. Whether a card's content breaks a market rule (UCAS, FERPA, ESOS, licensed-only visa advice) is an engine matter (B1, B18), not a screen matter. They are not claimed as covered (see the proposal in `qa/feedback-inbox.md`).

## Negative paths (all types)
- No consent: block "Consent required", no card (CP-8).
- Access lost during the run: block "Access refused", no card (CP-8).
- Engine or model unavailable, or live mode: block "Cards unavailable", no card (CP-10, CP-16).
- Crisis or concern flag: escalation block, no card (CP-7).
- Invalid request body: 400, never a 500 (CP-1).

## Flow to user types map

| screen / element | sapna-expert | gaurav-pm | gaurav-bhaiya | jaipur-counsellor | school-counsellor | govt-teacher | policy personas |
|---|---|---|---|---|---|---|---|
| `/` link to the panel | walk | walk | walk (hi) | walk | walk | walk (hi) | not walked |
| language select | not needed | not needed | walk | not needed | not needed | walk | not walked |
| reference-screen chips | walk | walk | walk (hi) | walk | walk | walk (hi) | not walked |
| pre-brief | not needed | walk | not needed | not needed | walk | not needed | not walked |
| card list, sources | walk | walk | walk (hi) | walk | walk | walk (hi) | content only |
| quiet mode, refresh | not needed | walk | walk (refresh) | walk (refresh) | not needed | walk (refresh) | not walked |
| escalation, 403, 503 blocks | walk by test | walk by test | walk by test | walk by test | walk by test | walk by test | not walked |

"Walk by test": the persona walk runs it through a fake runtime in the browser, because the demo runtime returns cards. The builder says how in the manifest.

## What the T-010 verdicts say about the web files
The cycle 3 FAIL verdict (commit `fb5959cd`, `qa/verdicts/t-010-live-cards.md`) failed engine criteria: B1 (the question and imperative escape lists) and B18 (the clarify-type gate and the cites-the-fact exemption), with the diagnosis in `qa/debug/t-010-live-cards-cycle3.md` ("loop design, not execution"). The cycle 0 checker drove `/sessions/live` in a real browser: 0 console errors, 3 cards (Check in, Widen, Clarify), a working Sources details, a working quiet toggle, dropped candidates' text absent from the DOM. Web-side findings were low: the web runtime has no knowledge base and a fixed counsellor id (ISS-t-010-c0-6), the feedback card id was not bound (ISS-t-010-c0-9, gone with the feedback route), and no persona-walk line (B17). Cycle 3 note 2d records that the engine's tail measure was widened because 4 `apps/web` tests went red on a demo card, and says the right fix is to move the web demo card or counts. So no finding was ever made against the web files. The recovery for the engine is separate.

## Proof (what the checker runs)
- The tests in the table above, single files, under `bash D:/vc/scripts/vc-testlock.sh`, each under `timeout` (commands in `plan.md`).
- Typecheck for `apps/web`.
- The existing `ui.test.tsx` and `admin-*` tests unchanged and green.
- A real browser run on `/sessions/live` in demo mode (command, port and URL in `plan.md`), English and Hindi, with console errors 0, evidence under `qa/evidence/browser-counsellor-panel-<date>/`.
- The B25.10 scope guard from `plan.md`: `git diff --name-only 9256b85a..HEAD` over `apps packages mcp skills config scripts package.json pnpm-lock.yaml` lists only the 12 named product files, and `git log 9256b85a..HEAD -- qa/contracts` lists only checker commits.
- Hostile variants as listed. The checker adds its own: a card prompt that is a long single word, a source with a 10,000-character quote, a student id with markup.

## Out of scope
- The production counsellor UI (B21). Card feedback (T-050). Live data. Voice. Resolving source ids to facts. Engine filters (B1, B18). The student's own screens.

## Open points
- Voice for gaurav-bhaiya (B25.12, `[PROPOSED]`, HUMAN_GATE-REQUEST pending Umesh) is an open point the owner decides. Nothing is built for voice in this unit. It is recorded as a `medium` persona finding with a Candidates row and does not by itself block PASS (B17's "high blocks PASS" is not read into it). English data under Hindi labels is likewise a recorded finding.
- Q1 (voice for gaurav-bhaiya) and Q2 (source id to fact) and Q6 (live data) and Q7 (feedback) are PARKED in `intent.md`, each with the reason.
- The Hindi wording is proposed and unchecked by a Hindi reader (Q4).
- The demo window and the counts are measured at build time (Q5, CP-21).
- Whether a check-in is already ordered first by the engine is pinned by test, not assumed (CP-5).

## The contract (B25)
The criterion is B25.1 to B25.13 in `qa/contracts/counselling-engine.md`, folded by the checker (commit `8d8051a5`) from the maker's proposal in `qa/feedback-inbox.md`. Where this spec disagrees with B25, B25 wins. Mapping: CP-1 and CP-2 to B25.3; CP-3, CP-4, CP-5, CP-15 and CP-20 to B25.2; CP-6 and CP-17 to B25.8; CP-7 to B25.4; CP-8, CP-9 and CP-10 to B25.5; CP-11 and CP-12 to B25.6; CP-13 to B25.7; CP-14 and CP-19 to B25.1; CP-16 to B25.9; CP-18 to B25.11; CP-21 to B25.13. B25.10 (scope guard) and B25.12 (personas) are in `plan.md`.
