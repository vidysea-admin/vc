# Plan: counsellor-panel (DRAFT, 2026-11-22)

**Originator:** Umesh. **Date:** 2026-11-22. **Status:** draft. Plan approval not yet given (project rule: a fresh goal-aligned checker approves a routine plan before code). Task T-072, branch `wave/counsellor-panel`, worktree `D:/vc/.worktrees/counsellor-panel`, base `integrate/vc-22nov` at `9256b85a`.

Intent: `intent.md`. Behaviours CP-1..CP-21 and the flow per user type: `spec.md`. The criterion is B25.1 to B25.13 in `qa/contracts/counselling-engine.md` (folded by the checker, commit `8d8051a5`, with the plan verdict `qa/verdicts/counsellor-panel-plan.md`). Where this plan or the spec disagrees with B25, B25 wins. Line numbers below are at `9256b85a` for today's files and at `a252ce11` for the old ones (`git show a252ce11:<path>`).

## Gates
- Plan approval before any code (the maker PLAN gate).
- The criterion is B25.1 to B25.13 in `qa/contracts/counselling-engine.md`, folded by the checker from the maker's proposal in `qa/feedback-inbox.md`. The maker does not edit `qa/contracts/`. Every row of `spec.md` and every unit below maps onto a B25 clause (CP-1 and CP-2 to B25.3, CP-3..5 to B25.2, CP-7 to B25.4, CP-8..10 to B25.5, CP-11 and CP-12 to B25.6, CP-13 to B25.7, CP-6 and CP-17 to B25.8, CP-16 to B25.9, CP-18 to B25.11, CP-14 and CP-19 to B25.1, CP-21 to B25.13; B25.10 is the scope guard and B25.12 the persona rule below).
- Each checker verdict is a file in `qa/verdicts/`. Only the checker passes the unit.
- The push gate (6c) is a separate step and is not part of this plan.

## What a252ce11 no longer fits (size of the change)
The 13 web files of `a252ce11` (27 Sept) do not port as they are. Reasons, each from today's code:
1. The engine needs a tenant-scoped database for cards (`packages/engine/src/cards/graph.ts:80-83`). The seed's consents and facts need tenant stamps (`apps/web/demo/seed.ts:182-205` is the pattern).
2. The engine now always runs a model check, the `verifier` skill (`packages/engine/src/cards/nodes.ts:229-262`). The demo mock provider needs a `verifier` response. Without it every card is dropped.
3. Card feedback is saved now (changed 28 Dec, freeze feature 9 / T-050; it used to throw `CardFeedbackUnavailableError`). The route, the thumbs, the "saved" chip and the readback exist, and "saved" shows only after the server confirmed.
4. `LiveCardsResult` has `preBrief` (`schemas.ts:143`). The separate pre-brief call goes.
5. Consent or fence loss mid-run throws `ProviderAuthorizationRefusedError` instead of returning `refused` (`graph.ts`). The service maps thrown errors by name.
6. `labels.ts` is now two dictionaries (English `LABELS` :10, Hindi `HINDI_LABELS` :86 with `satisfies Record<keyof typeof LABELS, string>`, enum maps :152 and :159). Every new label needs a Hindi value or typecheck fails.
7. The old UI test used a wrong escalation shape (`{severity, reason, turnId}`). Today's is `{type:"escalation", level, message, matched, turnId}` (`scribe/schemas.ts:60-66`).

Size: `seed.ts` is the largest change (about 137 added lines at `a252ce11`, of which about 40% change). `labels.ts` is a medium change. `CardsPanel.tsx` and `cards-service.ts` are medium. The two test files are rewritten by about 70%. Four files go as they are or nearly as they are (`api/cards/route.ts`, `contracts.ts` mostly, `page.tsx`, `runtime.ts` mostly). Result: 6 new files and 6 edited files (U1-U4 below).

## Per-file table: the 13 files of a252ce11

Verdict key: AS IS, WITH CHANGES, NOT PORTED.

| # | file | a252ce11 | today | verdict | what changes |
|---|---|---|---|---|---|
| 1 | `apps/web/demo/seed.ts` | added `DEMO_LIVE_*` ids :186-187, `liveTurn` :190, `DEMO_LIVE_REQUEST` :194-206 (4 turns), `DEMO_KB` :221-231, `demoPlanner` :233-270, consent :311, `cardsDeps` :325-330, `liveDemo` :371, `liveCards` :372, `preBrief` :373, `recordCardFeedback` :374, `readback().cardFeedback` :403-408 | `DemoRuntime` :126 (extends `ApprovalRuntime, SessionRuntime`), `createDemoRuntime` :179, tenant db :181-182, consents :190-212, `MockProvider` :225, `mode: "demo"` :264 | WITH CHANGES (largest) | Add the live window, KB stub, planner, consent and facts, each with `tenantId: demoTenant` and `${demoTenant}:` ids. Add a `verifier` mock response (reads the mock shape from `packages/engine/tests/cards-fixtures.ts`, default verifier). Fixed `now`. Drop feedback, readback, `preBrief`, counsellor id. Re-measure the demo (CP-21): the concern turn text and the three bad candidates are re-checked against today's engine. The 27 Sept counts are not copied. |
| 2 | `apps/web/src/app/api/cards/feedback/route.ts` | 22 lines, POST feedback | file did not exist | ADDED 28 Dec (freeze feature 9 / T-050) | POST saves, replaces or removes a thumb; GET reads the counsellor's thumbs. CP-13 now asserts the file exists. |
| 3 | `apps/web/src/app/api/cards/route.ts` | 22 lines, POST cards | pattern: `apps/web/src/app/api/sessions/route.ts` (`req.json()` in try/catch gives 400, `no-store`) | AS IS | Same shape as `api/sessions/route.ts`. Only the service import and name differ. |
| 4 | `apps/web/src/app/globals.css` | adds :120-125 `.banner-bad`, `.plain`, `.cards`, `.card-prompt`, `.card-check-in`, `.card .btn-choice.is-on` | 118 lines; has `.banner` :104, `.banner-info` :105, `.banner-warn` :106, `.banner-ok` :107, `.chip` :72, `.conf` :74, `.quote` :70, `.meta` :46; no `.banner-bad` | WITH CHANGES | Add the first five rules (use `--bad`, `--bad-bg`, which exist). Drop `.btn-choice.is-on` (no vote buttons). |
| 5 | `apps/web/src/app/page.tsx` | 39 lines, adds link to `/sessions/live` | `UiLabel` pattern at :17 (`title`) and :22 (`newSessionLinkHome`), `locale` already read | WITH CHANGES | Add one link, label via `<UiLabel name="liveLinkHome" initialLocale={locale} />`, `data-testid="live-cards-link"`, in the same block as the new-session link. |
| 6 | `apps/web/src/app/sessions/live/page.tsx` | 29 lines | pattern: `apps/web/src/app/sessions/new/page.tsx` (reads the locale cookie) | WITH CHANGES | Read the locale cookie as `sessions/new/page.tsx` does. Call `requestCards(rt, rt.liveDemo)` so the 403 and 503 states share one path. No separate pre-brief call. If `rt.liveDemo` is absent (live mode), render the "Cards unavailable" view. Pass `initialView`. |
| 7 | `apps/web/src/components/CardsPanel.tsx` | 257 lines: `TYPE_LABELS` :20, `PreBrief` :43, `CardList` :83 (votes :85, `<details>` :121, vote buttons :137, counts :149), `CardsPanel` :161 (`votes` :165, `saved` :166, feedback fetch :185, refresh button :225, saved chip :228) | pattern: `ApprovalScreen.tsx` `useUiLocale` :37, `UiLabel` :61, `.conf` meter markup :437 | WITH CHANGES (medium) | Remove votes, `saved`, thumbs and the feedback fetch. Use `useUiLocale` and `getDictionary`, not the bare `LABELS`. Add confidence (`.conf` meter and `NN%`). Sources open (`<details open>`). Add the escalation block (level label and turn id; the view object and the client props hold only `level` and `turnId`, never `message` or `matched`). Add states: consent required, access refused, cards unavailable, planner statuses. Pre-brief from `result.preBrief`. Render a `check-in` card first whatever the order of the result (stable order for the rest). Refuse, never cut: the panel parses the view with `CardsViewSchema` and, if the parse fails (4 cards, a card with no source, a script-like prompt, a quiet view holding a non-check-in card, `droppedCount` different from `dropped.length`), shows the `cards_unavailable` state. It never slices a 4-card result to 3 (B25.3). Source-kind enum labels. Pure helpers `buildCardsRequest(request, quiet)` and `cardsViewToPanel(view)` so tests need no browser. Test ids: `pre-brief`, `cards-panel`, `cards`, `quiet-toggle`, `refresh-cards`, `card-counts`, `count-held`, `count-suppressed`, `count-dropped`, plus new `escalation-block` and `data-state`. Transcript section reuses existing labels. |
| 8 | `apps/web/src/components/labels.ts` | adds :78-97 `liveTitle`, `liveLinkHome`, ..., `cardUseful` :92, `cardNotUseful` :93, `feedbackSaved` :94, `statePlannerDown` :97 | 177 lines: `LABELS` :10, `HINDI_LABELS` :86, `EN_ENUMS` :152, `HI_ENUMS` :159 | WITH CHANGES (medium) | Add each key to both dictionaries. Add enum groups for card type, escalation level, source kind. Do not add `cardUseful`, `cardNotUseful`, `feedbackSaved`. Rename `statePlannerDown` to `stateCardsUnavailable`. Add `referenceScreen`, `referenceDemoData`, `stateAccessRefused`. Reuse `colConfidence`, `student`, `session`, `colTurn`, `sectionTranscript`, `colTranscriptText`, `none`. Wording in the next section. |
| 9 | `apps/web/src/server/cards-service.ts` | 75 lines: `CardsRuntime` :25, `errorName` :37, `requestCards` :46, `submitCardFeedback` :58 | pattern: `apps/web/src/server/session-service.ts` (`Reply<T>` :25, name checks) | WITH CHANGES (medium) | Drop `submitCardFeedback` and its imports. `CardsRuntime.liveCards` is optional; no `preBrief`, no `recordCardFeedback`. `requestCards` parses the body with `CardsRequestSchema` (400 `invalid`); no `liveCards` gives 503 `cards_unavailable`; result `refused` gives 403 `consent_required`; thrown `ConsentRequiredError` gives 403 `consent_required`; `ProviderAuthorizationRefusedError` or `StudentFencedError` give 403 `authorization_refused`; `AbortError` or `AiUnavailableError` give 503 `cards_unavailable`; unknown errors are rethrown. An engine `escalated` result is turned into an `escalated` view that carries only `level` and `turnId` (`message` and `matched` are dropped in the service, so they are not in the response body). Every body is parsed with `CardsViewSchema` before it is returned; a result that fails the parse (and, with `quiet: true` in the request, a result holding a non-check-in card) gives 503 `cards_unavailable` with nothing of the failed result in the body (B25.3, B25.8). |
| 10 | `apps/web/src/server/contracts.ts` | adds :118-156: `CardsRequestSchema = LiveCardsInputSchema` :122, `CardsViewSchema` :126, `CARD_ID_PATTERN` :134, `CardFeedback*` :138- | `InvalidSchema` :50, `ApprovalViewSchema` :53 | WITH CHANGES (small) | Keep `CardsRequestSchema`, importing from `@vc/engine/cards/schemas`. `CardsViewSchema` is a discriminated union on `state`: `cards` (the engine's ok, ai_unavailable and planner_failed results, at most 3 cards), `escalated` (only `level` and `turnId`; no `message`, no `matched`), `consent_required`, `authorization_refused`, `cards_unavailable`, `invalid` (reuse `InvalidSchema`). Drop `CARD_ID_PATTERN` and all `CardFeedback*`. |
| 11 | `apps/web/src/server/runtime.ts` | `WebRuntime extends ApprovalRuntime, SessionRuntime, CardsRuntime` :37, `liveDemo` :44, `WEB_REFERENCE_COUNSELLOR_ID` :52, `liveCards`/`preBrief`/feedback wiring :72-76 | `WebRuntime` :25, `createLiveRuntime` :36, `resolveMode` :21-23, `setRuntimeForTests` :72 | WITH CHANGES (small) | `WebRuntime` also extends `CardsRuntime` with optional `liveDemo?: CardsRequest`. Do not wire cards in `createLiveRuntime` (the db is unscoped, there is no identity, and the data boundary). Drop the counsellor id, `preBrief`, feedback wiring. |
| 12 | `apps/web/tests/cards-api.test.ts` | 105 lines | pattern: `apps/web/tests/session-api.test.ts` | WITH CHANGES (about 70% rewritten) | Created in U2 (the first unit that needs it); U3 adds to it. Keep the structure. Drop the two feedback tests. Re-measure the counts. Add the CP-1, 2, 6..10, 16, 18, 21 tests. |
| 13 | `apps/web/tests/cards-ui.test.tsx` | 81 lines | pattern: `apps/web/tests/ui.test.tsx` (the `textNodes()` helper, label census) | WITH CHANGES (about 70% rewritten) | Drop the "recorded vote is pressed" test. Use today's escalation shape. Created in U1 (the first unit that needs it); U4 adds to it. Add the CP-2..5, 7, 11..15, 17, 19, 20 tests. |

Counts: 1 as is, 1 not ported, 11 with changes.

## Label wording (proposed; both dictionaries)
Every label is at most 6 words, no trailing `.` or `!`, not script-like. The existing label tests in `apps/web/tests/ui.test.tsx` (:99-128, :207-213) are the arbiter. If a label fails `isScriptLike`, the builder renames it and records the new wording in the manifest.

| key | English | Hindi (proposed; a Hindi reader checks it, Q4) |
|---|---|---|
| `liveTitle` | Live session | लाइव सत्र |
| `liveLinkHome` | Open the live cards panel | लाइव कार्ड पैनल खोलें |
| `referenceScreen` | Reference screen | संदर्भ स्क्रीन |
| `referenceDemoData` | Synthetic demo data | काल्पनिक डेमो डेटा |
| `sectionPreBrief` | Pre-brief | सत्र से पहले का सार |
| `preBriefKnown` | Already known | पहले से ज्ञात |
| `preBriefOpen` | Still open | अभी खुला |
| `preBriefDoNotAsk` | Do not ask | न पूछें |
| `sectionCards` | Live cards | लाइव कार्ड |
| `quietMode` | Quiet mode | शांत मोड |
| `refreshCards` | Refresh cards | कार्ड फिर लाएँ |
| `cardsNone` | No cards yet | अभी कोई कार्ड नहीं |
| `cardsHeld` | Held back | रोके गए |
| `cardsSuppressed` | Hidden by quiet mode | शांत मोड में छिपे |
| `cardsDropped` | Dropped as unverified | असत्यापित होने से हटाए |
| `cardSources` | Sources | स्रोत |
| `stateConsentRequired` | Consent required | सहमति आवश्यक |
| `stateAccessRefused` | Access refused | पहुँच अस्वीकृत |
| `stateEscalated` | Safety flag | सुरक्षा चेतावनी |
| `stateCardsUnavailable` | Cards unavailable right now | अभी कार्ड उपलब्ध नहीं |
| enum card type | Widen, Challenge, Clarify, Compare, Evidence, Check in | विस्तार, चुनौती, स्पष्टीकरण, तुलना, प्रमाण, हालचाल |
| enum escalation level | Concern, Crisis | चिंता, संकट |
| enum source kind | Transcript, Profile, Knowledge base | बातचीत, प्रोफ़ाइल, ज्ञान भंडार |

Reused labels, no new key: `colConfidence`, `student`, `session`, `colTurn`, `sectionTranscript`, `colTranscriptText`, `none`.

## Build units
One builder, in this order, because the two test files and `labels.ts` are shared across units. Each unit writes its tests first, shows them fail, then writes the code. The builder installs dependencies once in the worktree (it has no `node_modules`) and says so in the manifest.

| unit | spec | slice | edit in place | new file (reason no existing file can hold it) | tests first (names) |
|---|---|---|---|---|---|
| U1 | CP-12, CP-14, CP-13 (labels part); B25.1, B25.6, B25.7 | contracts and labels | `apps/web/src/server/contracts.ts` (add `CardsRequestSchema`, `CardsViewSchema` after :61), `apps/web/src/components/labels.ts` (add keys at :10 and :86, enum groups at :152 and :159) | `apps/web/tests/cards-ui.test.tsx` (created here, the first unit that needs it; no existing UI test covers cards) | `cards-ui.test.tsx`: "new labels exist in both dictionaries and hi is Devanagari"; "reference screen notice in en and hi"; plus the existing `ui.test.tsx` label tests must stay green |
| U2 | CP-16, CP-21; B25.9, B25.13 | demo runtime | `apps/web/demo/seed.ts` (`DemoRuntime` :126, `createDemoRuntime` :179), `apps/web/src/server/runtime.ts` (`WebRuntime` :25) | `apps/web/tests/cards-api.test.ts` (created here, the first unit that needs it; no existing test file covers cards) | `cards-api.test.ts`: "seed ids are synthetic"; "live runtime has no cards path"; "demo window yields cards through the real graph" |
| U3 | CP-1, CP-2, CP-6..CP-10, CP-18; B25.3, B25.4, B25.5, B25.8, B25.11 | service and route | none | `apps/web/src/server/cards-service.ts` (`session-service.ts` is scribe-only: its runtime type, replies and error map are for scribe sessions, and cards need their own); `apps/web/src/app/api/cards/route.ts` (a route is a file in Next.js; no existing route handles cards). Adds tests to `cards-api.test.ts` (created in U2). | `cards-api.test.ts`: "rejects a body the engine schema refuses"; "refused results give 503 cards_unavailable" (4 cards, a card with no source, a script-like prompt, a quiet result with a non-check-in card, `droppedCount` mismatch; nothing of the result in the body); "crisis window escalates before any provider call"; "escalation view and body hold no message or matched marker" (unique markers in `message` and `matched`, searched in the response body and the view object); "403 consent required for a student with no consent"; "403 access refused for authorization errors"; "refused result becomes 403 consent_required"; "503 when cards are unavailable"; "quiet request reaches the engine as quiet"; "route sets no-store" |
| U4 | CP-3..CP-5, CP-7, CP-11, CP-13, CP-15, CP-17, CP-19, CP-20; B25.1, B25.2, B25.4, B25.6, B25.7, B25.8 | panel, page, home link, css | `apps/web/src/app/page.tsx` (link near :22), `apps/web/src/app/globals.css` (append rules) | `apps/web/src/components/CardsPanel.tsx` (`ApprovalScreen.tsx` is the post-session scribe approval screen with its own state; the live panel is a different screen and a different data shape); `apps/web/src/app/sessions/live/page.tsx` (no existing route is `/sessions/live`). Adds tests to `cards-ui.test.tsx` (created in U1). | `cards-ui.test.tsx`: "never renders more than three cards" (a 4-card view shows the unavailable state, no cut); "check-in card comes first" (a hand-built result with the check-in last); "quiet view with a non-check-in card shows the unavailable state"; "escalation shows level and turn, no cards, and no message or matched marker in the view object, props or markup"; the CP-3, 4, 11, 13, 15, 17, 19, 20 names in `spec.md` |

The six new files are exactly those `a252ce11` added, minus the feedback route, and each is created once: the two test files in U1 and U2, the service and route in U3, the panel and page in U4. B25.10 lists the same 12 product files (6 new, 6 edited); a 13th file needs the owner's say-so first, so if a unit seems to need one, the builder stops and asks.

## Never change
- `packages/engine/src/cards/` (the engine's cards code, including its filters: T-010's B1 and B18 leaks are for the recovery units).
- `apps/api/src/`.
- `qa/contracts/` (the maker never edits it; the checker's own commits there are allowed and are not part of the product diff).
- `apps/web/src/app/admin/` and `apps/web/tests/admin-*` (another session has uncommitted edits to the admin screens in the root checkout; this worktree is untouched by them).
- Also not touched: `packages/db`, `packages/schemas`, `skills/`, `apps/widget`, `mcp/`, `docs/DECISIONS.md`, `ARCHITECTURE.md`, `TASKS.md`, `.claude/`, `qa/QUEUE.md`, `qa/issues.jsonl`, every `.env` file, and the existing tests (`ui.test.tsx`, `new-session-ui.test.tsx`, `session-api.test.ts`, `api.test.ts`).

## Verify commands
Run from `D:/vc/.worktrees/counsellor-panel/apps/web`, one file at a time, each under `timeout`, always through the lock. Never pipe the output (a pipe can hide a refusal).

```
bash D:/vc/scripts/vc-testlock.sh timeout 300 pnpm exec tsx --test tests/cards-api.test.ts
bash D:/vc/scripts/vc-testlock.sh timeout 300 pnpm exec tsx --test tests/cards-ui.test.tsx
bash D:/vc/scripts/vc-testlock.sh timeout 300 pnpm exec tsx --test tests/ui.test.tsx
bash D:/vc/scripts/vc-testlock.sh timeout 300 pnpm exec tsx --test tests/new-session-ui.test.tsx
bash D:/vc/scripts/vc-testlock.sh timeout 300 pnpm exec tsc --noEmit
```

The last line is the `typecheck` script (`apps/web/package.json:12`). The lock waits for the shared mutex; long waits are normal, so the builder waits and never quits on a busy lock. The whole `pnpm test` is for the 6c gate, not for each unit. Scope guard (B25.10), run from the worktree root. The product diff against the base must list only the 12 named files:

```
git -C D:/vc/.worktrees/counsellor-panel diff --name-only 9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml
git -C D:/vc/.worktrees/counsellor-panel log --format="%an %h %s" 9256b85a..HEAD -- qa/contracts
```

The first command lists exactly: `apps/web/src/app/sessions/live/page.tsx`, `apps/web/src/app/api/cards/route.ts`, `apps/web/src/components/CardsPanel.tsx`, `apps/web/src/server/cards-service.ts`, `apps/web/tests/cards-api.test.ts`, `apps/web/tests/cards-ui.test.tsx`, `apps/web/demo/seed.ts`, `apps/web/src/app/globals.css`, `apps/web/src/app/page.tsx`, `apps/web/src/components/labels.ts`, `apps/web/src/server/contracts.ts`, `apps/web/src/server/runtime.ts`. Anything else (so anything under `packages/engine/src/cards/`, `apps/api/src/`, `apps/web/src/app/admin/`, `apps/web/tests/admin-*`, or an existing test) is a failure. The second command lists only the checker's commits (the criterion fold is one); a maker commit there is a failure. The guard is not a diff of `qa/contracts` against the base, because the checker's fold commit is on this branch and would make that diff red on a correct build.

Data-boundary source grep (B25.9), over the six new files: no `http://` or `https://` literal, no `node:http`, `node:https` or `node:net` import, no `process.env` read, no `dangerouslySetInnerHTML`; the only `fetch` is the panel's same-origin relative `/api/cards` (the Refresh button). The `cards-api.test.ts` run passes with `MONGODB_URL` and every provider key unset. The browser run checks the network log (`browser_network_requests`): every request goes to the local origin.

## Showing the screen in a real browser
Demo mode (the variable `VC_WEB_MODE` is unset: `resolveMode` returns demo unless it is exactly `live`, `runtime.ts:21-23`). The `dev` and `demo` scripts hard-code port 3108, which another session may hold, so the builder starts the server on another port from `D:/vc/.worktrees/counsellor-panel/apps/web`:

```
pnpm exec next dev --webpack --port 3172
```

URL: `http://127.0.0.1:3172/sessions/live`, and `http://127.0.0.1:3172/` for the link. Drive it with the Playwright MCP tools (no `curl`). Steps: open `/`, take a snapshot; click the link `live-cards-link`; check the chips, the pre-brief, at most 3 cards with Sources open, the counts and the transcript; tick Quiet mode and press Refresh cards; switch the language select (`ui-locale`) to हिन्दी and repeat; read the console (0 errors). Stop only the process the builder started. Evidence goes to `qa/evidence/browser-counsellor-panel-<date>/` (screenshots, console log, the snapshot text). The error blocks (consent, access refused, unavailable, escalation) are shown through the unit tests, not the browser, since the demo runtime serves the cards path.

## Persona walk rule (B17)
The manifest carries a walk line for each of the six counsellor personas in `spec.md` (`gaurav-bhaiya`, `govt-teacher`, `sapna-expert`, `gaurav-pm`, `jaipur-counsellor`, `school-counsellor`). A walk names the hops it took and the element on each. It states "voice not provided" for `gaurav-bhaiya`. Voice (B25.12, `[PROPOSED]`, HUMAN_GATE-REQUEST pending Umesh) is an open point the owner decides: nothing is built for voice in this unit, and the missing voice input is recorded as a `medium` persona finding with a Candidates row. It is not a blocker and does not by itself stop this unit's PASS, so a later checker must not read B17's "high blocks PASS" into it. English data under Hindi labels (card and transcript text is not translated) is likewise a recorded finding, not a label defect. The policy personas are content-only and are not walked. A Hindi reader checks the Hindi wording at the `gaurav-bhaiya` and `govt-teacher` walk (Q4).

## Risks
- Today's `isScriptLike` may reject a proposed label. The label tests decide; the builder renames and records it.
- The demo's concern turn may escalate or may not flag under today's guard. If it escalates, no cards show and the demo shows nothing useful. The builder then changes the demo window (the turns and the planner's candidates, in `seed.ts` only), never the engine (Q5).
- The demo may let fewer than 3 cards through the verifier. The builder measures and records the real count, and the test pins that count, not 3.
- The engine's open B1 and B18 leaks (T-010) mean a card may show a script-like line. The screen shows what the engine returns. B25 says the screen does not cover this.
- No `node_modules` in the worktree. The first install is slow and takes the shared lock.
- Another session's uncommitted admin edits in the root checkout never reach this branch. A merge conflict in `labels.ts` is possible if that session also edits it. The builder checks `git -C <root> status` for `labels.ts` before the merge and says so.
