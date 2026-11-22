# counsellor-panel (T-072) falsification

Tested commit: `e2c9e40ac45972d45ef26ef18401af0f35d3c692` (product tree of `545e15a1`). Copy: `D:/vc/.worktrees/cp-falsify`
(detached at that commit, tree clean after every restore; left in place). The bound tree was never edited.
Each row is ONE named edit in the copy; the test named is run alone (`pnpm exec tsx --test --test-name-pattern=<name> tests/<file>`,
1 test, 0 pass, 1 fail); the edit is restored before the next. Machine record: `falsify-run-e2c9e40.json`.
Runs: one shared-lock hold for M1-M13, plus a second short hold for M3 only (see the note under the table).

| Mutant | Clause | The one edit | Test run | Exact failing assertion | Result |
|---|---|---|---|---|---|
| M1 | B25.1 | `CardsPanel.tsx`: the reference-screen chip shows the title label | cards-ui "reference screen notice in en and hi..." | `AssertionError: en: Reference screen chip` | RED |
| M2 | B25.2 | `CardsPanel.tsx`: `<details open>` becomes `<details>` | cards-ui "sources are open without a click..." | `AssertionError: Expected values to be strictly equal: 0 !== 1` | RED |
| M3 | B25.3 | `contracts.ts`: `.max(MAX_VISIBLE_CARDS)` becomes `.max(4)` | cards-ui "never renders more than three cards..." | `AssertionError: no card at all` (`4 !== 0`: four cards were rendered) | RED |
| M4 | B25.4 | `cards-service.ts`: the escalated view also carries the engine `message` (and the reply skips the view parse) | cards-api "escalation: level concern and crisis map through..." | `ZodError: Unrecognized key(s) in object: 'message'` (the test parses the body with the strict view schema) | RED |
| M5 | B25.5 | `cards-service.ts`: an engine `refused` result answers 503 instead of 403 consent_required | cards-api "refused result becomes 403 consent_required..." | `AssertionError: 503 !== 403` | RED |
| M6 | B25.6 | `labels.ts`: the Hindi `cardSources` loses its Devanagari | cards-ui "new labels exist in both dictionaries..." | `AssertionError: hi.cardSources has no Devanagari` | RED |
| M7 | B25.7 | new file `src/app/api/cards/feedback/route.ts` | cards-ui "no feedback anywhere" | `AssertionError: no feedback route` | RED |
| M8 | B25.8 | `CardsPanel.tsx`: `useState(false)` becomes `useState(true)` for the quiet toggle | cards-ui "quiet mode: opens unticked..." | `AssertionError: the page opens unticked even if the request said quiet` | RED |
| M9 | B25.9 | `runtime.ts`: the live runtime gets a `liveCards` | cards-api "live runtime has no cards path" | `AssertionError: createLiveRuntime wires no cards` | RED |
| M10 | B25.10 | a 13th product file `apps/web/src/extra.ts` committed in the copy | scope guard `git diff --name-only 9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` | the guard lists `apps/web/src/extra.ts`, a path outside the 12 | RED (guard) |
| M11 | B25.11 | `route.ts`: the success response drops its `no-store` header | cards-api "route sets no-store on success and on every error path" | `AssertionError: null !== 'no-store'` | RED |
| M12 | B25.12 | (none) | no automated instrument | B25.12 is the persona walk lines in the manifest plus the browser walk (files `01` to `06` in `qa/evidence/browser-counsellor-panel-2026-11-22/`). Not falsified; not claimed | NO INSTRUMENT |
| M13 | B25.13 | `seed.ts`: the demo window's concern turn becomes a crisis turn | cards-api "demo window yields cards through the real graph" | `AssertionError: the demo window is not escalated or refused: {"status":"escalated","escalation":{"type":"escalation","level":"crisis",...` | RED |

Notes, stated plainly:
- Runner defect found and fixed: the first falsification hold (same commit) used the wrong `bash` on PATH (the Windows WSL
  launcher), so every mutant ended as ERROR with no test output and M10 never committed. Nothing was read as RED from it. The
  runner was changed to call Git bash by full path and rerun; the table is from that rerun.
- M3 was first run against the cards-api test "refuses a result that fails the view schema", and it stayed GREEN: that test's
  4-card case is already refused by the engine's own result schema before the view schema is reached, so the view-schema cap is
  not what it exercises. The view-schema cap (never cut to 3) is proved by the cards-ui test named in the table, which feeds
  the view schema directly; that is the row's run (second lock hold, M3 only). The cards-api 4-card case is a second,
  engine-side refusal and is not claimed as the proof of the view cap.
- M4 is red because the leaked key is caught by the strict view schema inside the test, not by a text comparison.
