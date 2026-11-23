# counsellor-panel (T-072) falsification, repaired head

Tested commit: `60bc3423df6f823f024a7b91544d3e8e532d2dba`. Copy: `D:/vc/.worktrees/cp-falsify` (detached at that commit, tree clean after every restore; left in place).
The bound tree was never edited. Each row is ONE named edit in the copy; the test named is run alone
(`pnpm exec tsx --test --test-name-pattern=<name> tests/cards-ui.test.tsx`, 1 test, 0 pass, 1 fail); the edit is restored before the next. Machine record:
`falsify-run-60bc342.json`; one shared-lock hold (the same one as `precheck-60bc342.md`).

## Rows rerun on this head (files or tests whose blob changed: `CardsPanel.tsx`, `cards-ui.test.tsx`)

| Mutant | Clause | The one edit (single hunk, single file) | Test run | Exact failing assertion | Result |
|---|---|---|---|---|---|
| M1 | B25.1 | `CardsPanel.tsx`: the reference-screen chip shows the title label | "reference screen notice in en and hi..." | `AssertionError: en: Reference screen chip` | RED |
| M2 | B25.2 | `CardsPanel.tsx`: `<details open>` becomes `<details>` | "sources are open without a click..." | `AssertionError: Expected values to be strictly equal` | RED |
| M3 | B25.3 | `contracts.ts`: `.max(MAX_VISIBLE_CARDS)` becomes `.max(4)` | "never renders more than three cards..." | `AssertionError: no card at all` | RED |
| M6 | B25.6 | `labels.ts`: the Hindi `cardSources` loses its Devanagari | "new labels exist in both dictionaries..." | `AssertionError: hi.cardSources has no Devanagari` | RED |
| M7 | B25.7 | new file `src/app/api/cards/feedback/route.ts` | "no feedback anywhere" | `AssertionError: no feedback route` | RED |
| M8 | B25.8 | `CardsPanel.tsx`: `useState(false)` becomes `useState(true)` for the quiet toggle | "quiet mode: opens unticked..." | `AssertionError: the page opens unticked even if the request said quiet` | RED |
| M10 | B25.10 | a 13th product file `apps/web/src/extra.ts` committed in the copy | the scope guard command | the guard lists `apps/web/src/extra.ts`, outside the 12 | RED (guard) |
| P1 | B25.8 (review P1) | `CardsPanel.tsx` `createPanelController`: the line `if (id !== latest) return;` removed | "latest request wins..." | `AssertionError: only the latest request's view is ever shown` | RED |
| P2a | B25.8 (review P2) | `CardsPanel.tsx` `refreshButtonProps`: `disabled: !hasRequest` becomes `disabled: busy \|\| !hasRequest` | "the Refresh button is never `disabled` while busy (focus stays)..." | `AssertionError: busy must not set disabled: a disabled button under focus drops focus to the page` | RED |
| P2b | B25.8 (review P2) | `CardsPanel.tsx` `press()`: `return inFlight ? Promise.resolve() : run(quiet);` becomes `return run(quiet);` | "Refresh is ignored while a request is in flight..." | `AssertionError: no second request while one is in flight` | RED |
| P3 | B25.6 (review P3) | `CardsPanel.tsx`: the cards container loses `aria-live="polite"` | "the cards container is a polite live region..." | `AssertionError: and is a polite live region` | RED |
| P4 | B25.8 (review P4) | `CardsPanel.tsx` `toggle()`: `return run(next);` becomes `return run(true);` | "quiet toggle sends quiet true then false..." | `AssertionError: unticking sends quiet: false` | RED |

That is 12 runs, all red; M3's mutant is the one that stayed green against the cards-api test in the first falsification (see `falsify-e2c9e40.md`), and it is
run here against the cards-ui test only.

## Rows from `falsify-e2c9e40.md` that stay valid (no rerun)

M4 (`cards-service.ts`), M5 (`cards-service.ts`), M9 (`runtime.ts`), M11 (`route.ts`) and M13 (`seed.ts`) mutate files whose blobs are the same on `e2c9e40a` and
`60bc3423`, and their tests are in `cards-api.test.ts`, whose blob is the same too (444a084aa9). Their results are the earlier ones (all RED) and were not rerun.
M12 (B25.12) has no automated instrument: it is the persona walk and the browser run, never a pass by mutant.

## Not claimed

- The browser-only parts of the repair (the real `onChange` and `onClick` reaching the controller, keyboard focus, the screen reader announcement) have no mutant.
  The first two were seen in the browser run (`08-repair-walk.json`); the third was not run.
- The repair file itself: the red-first run is in `tdd-logs/red-repair-60bc342.txt` (5 of 6 new tests failed on the old behaviour; the sixth is covered by P4 above).
- The mutants are the maker's, run by the same agent that built the unit. The checker's own are the ones that count.
