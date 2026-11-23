# counsellor-panel (T-072) builder precheck

Tested commit: `e2c9e40ac45972d45ef26ef18401af0f35d3c692` (branch `wave/counsellor-panel`). The product tree is the one of
`545e15a1`; `e2c9e40a` only adds the browser evidence (it was committed under `qa/evidence/counsellor-panel/` and moved after the check to the folder the contract names, `qa/evidence/browser-counsellor-panel-2026-11-22/`, B25.12). The commit that adds this file
and the falsification table is documents-only (no product path).

Run: 2026-11-22, one shared-lock hold (`vc-testlock.sh`, slot 0, free RAM 5.9 GB), from `D:/vc/.worktrees/counsellor-panel/apps/web`.
Raw output: `precheck-run.txt` (same folder). Every command below was run on the tested commit.

## Commands and counts

| # | Command (run in apps/web) | tests | pass | fail | skipped |
|---|---|---|---|---|---|
| 1 | `timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` | 18 | 18 | 0 | 0 |
| 2 | `timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` | 22 | 22 | 0 | 0 |
| 3 | `timeout 900 pnpm exec tsx --test tests/ui.test.tsx` | 22 | 22 | 0 | 0 |
| 4 | `timeout 900 pnpm exec tsx --test tests/api.test.ts` | 14 | 14 | 0 | 0 |
| 5 | `timeout 900 pnpm exec tsx --test tests/session-api.test.ts` | 3 | 3 | 0 | 0 |
| 6 | `timeout 900 pnpm exec tsx --test tests/new-session-ui.test.tsx` | 5 | 5 | 0 | 0 |
| 7 | `timeout 900 pnpm exec tsc --noEmit` | exit 0, no output | | | |
| 8 | `git diff --name-only 9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` | lists exactly the 12 files (see B25.10) | | | |
| 9 | `git log --oneline 9256b85a..HEAD -- qa/contracts` | one line: `8d8051a5 qa: fold counsellor-panel criterion as B25 (13 clauses) + plan verdict CHANGES-NEEDED` (checker commit) | | | |

Not run: any admin test, any other web test file, the package's full test script, any test outside `apps/web`. Existing test
files were not changed. Tests 3-6 are the existing web tests that touch the edited files (`labels.ts`, `contracts.ts`,
`runtime.ts`, `page.tsx`, `seed.ts`); they stay green.

## Per clause

| Clause | Proof (test name in the file, or guard) | Command # | Result |
|---|---|---|---|
| B25.1 entry, notice | cards-ui: "reference screen notice in en and hi; an unknown locale falls back to English"; "home page links to the live panel with a label". Real browser: `qa/evidence/browser-counsellor-panel-2026-11-22/01-home-en.png`, `qa/evidence/browser-counsellor-panel-2026-11-22/02-live-en.snapshot.md` (the two chips) | 2 | pass |
| B25.2 cards, sources, order | cards-ui: "card shows type, prompt, confidence and sources...", "sources are open without a click...", "confidence 0.0 and 1.0...", "check-in card comes first...", "a 10,000-character single word...", "counts shown from the result...", "pre-brief shows three headings..." | 2 | pass |
| B25.3 typed boundaries, fail closed | cards-api: "rejects a body the engine schema refuses", "route: malformed JSON is 400", "refuses a result that fails the view schema"; cards-ui: "view schema accepts a plain result and refuses what B25.3 lists", "never renders more than three cards...", "refresh posts the request to /api/cards and fails closed" | 1, 2 | pass |
| B25.4 safety first | cards-api: "crisis window escalates before any provider call...", "escalation: level concern and crisis map through; a marker in message and matched never reaches the body"; cards-ui: "escalation view carries the level and the turn id only", "escalation shows the level and the turn id, no card, no pre-brief; message and matched appear nowhere" | 1, 2 | pass |
| B25.5 refusals leak nothing | cards-api: "403 consent required...", "refused result becomes 403 consent_required...", "403 access refused...", "503 when cards are unavailable...", "an unknown error is rethrown (500)..."; cards-ui: "error states show their plain label and no card, in en and hi" | 1, 2 | pass |
| B25.6 no written sentences | cards-ui: "new labels exist in both dictionaries and hi is Devanagari", "no stray text in en and hi", "escapes card text..." | 2 | pass |
| B25.7 no fake feedback | cards-ui: "no feedback anywhere" (no feedback route file, no thumbs/saved label) | 2 | pass |
| B25.8 quiet mode | cards-ui: "quiet mode: opens unticked, sends quiet, shows check-ins and a hidden count only", "dropped candidates are counted, never shown"; cards-api: "quiet request reaches the engine as quiet", "a good result is sent as a view without the engine's dropped list..." | 1, 2 | pass |
| B25.9 data boundary | cards-api: "seed ids are synthetic", "live runtime has no cards path", "data boundary: the new server files make no network call and read no environment", "the demo path runs with no database URL and no provider key set"; cards-ui: "the new UI files make no call to another host". Real browser: `qa/evidence/browser-counsellor-panel-2026-11-22/06-network-same-origin.txt` (every request is 127.0.0.1) | 1, 2 | pass |
| B25.10 scope guard | commands 8 and 9 | 8, 9 | pass: the 12 files only (`demo/seed.ts`, `route.ts`, `globals.css`, `app/page.tsx`, `sessions/live/page.tsx`, `CardsPanel.tsx`, `labels.ts`, `cards-service.ts`, `contracts.ts`, `runtime.ts`, `cards-api.test.ts`, `cards-ui.test.tsx`); contracts log is the checker's commit only |
| B25.11 cache | cards-api: "route sets no-store on success and on every error path" | 1 | pass |
| B25.12 personas, browser walk | Browser walk done (see below). The per-persona walk lines in the manifest are the maker's | browser | walk done: en, quiet, hi, refresh; console 0 errors and 0 warnings on the page; voice not provided (recorded finding) |
| B25.13 demo shows something | cards-api: "demo window yields cards through the real graph" | 1 | pass; measurement below |

## B25.13 measurement at the tested commit

From the demo runtime (`createDemoRuntime().liveCards(DEMO_LIVE_REQUEST)`, asserted in the test) and seen in the browser:
status `ok`; shown cards 3 (check-in 100%, widen 80%, clarify 70%, each with at least one source); held back 2; hidden by
quiet mode 0 (4 with quiet on, the engine's `suppressedByQuiet`); dropped as unverified 3 with reasons
`already_known`, `script_like`, `uncited`; pre-brief: 3 known facts, 4 open questions, do-not-ask lists budget, course, destination.
The mock planner was called at least once (`cardsCalls() >= 1`). The demo window has a concern turn (t3), so the check-in
card comes first; it does not escalate.

## Browser walk (real browser, `next dev --webpack`, port 3172, demo mode, no `.env`, no secret set)

Steps: `/` (link) -> `/sessions/live` English (both chips, 3 cards with sources open, pre-brief, transcript) -> Refresh (one
`POST /api/cards` 200) -> Quiet mode ticked + Refresh (check-in card only, hidden count 4) -> Language to Hindi + Refresh
(Devanagari labels; card prompt, quotes, pre-brief items and transcript stay English, as B25.12 records).
Files: `qa/evidence/browser-counsellor-panel-2026-11-22/01-home-en.png`, `qa/evidence/browser-counsellor-panel-2026-11-22/02-live-en.png`, `qa/evidence/browser-counsellor-panel-2026-11-22/02-live-en.snapshot.md`, `qa/evidence/browser-counsellor-panel-2026-11-22/03-live-en-quiet.png`, `qa/evidence/browser-counsellor-panel-2026-11-22/03-live-en-quiet.snapshot.md`,
`qa/evidence/browser-counsellor-panel-2026-11-22/04-live-hi.png`, `qa/evidence/browser-counsellor-panel-2026-11-22/04-live-hi.snapshot.md`, `qa/evidence/browser-counsellor-panel-2026-11-22/05-console-errors.txt` (page console since the last navigation: 0 errors, 0
warnings), `qa/evidence/browser-counsellor-panel-2026-11-22/06-network-same-origin.txt` (14 requests, all `127.0.0.1:3172`, dev-server hot-update files included).
The first console export of the session also held other tabs' messages (a browser extension and third-party pages); it
was replaced by the page-scoped export, so no foreign host appears in the evidence.
The dev server was stopped afterwards (port 3172 no longer listening).
