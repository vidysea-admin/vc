# counsellor-panel (T-072) builder precheck, repaired head

Tested commit: `60bc3423df6f823f024a7b91544d3e8e532d2dba` (branch `wave/counsellor-panel`), the code head after the senior review repair (P1 to P4,
`senior-review.md` in this folder). Against the earlier tested commit `e2c9e40a` only two product files changed:
`apps/web/src/components/CardsPanel.tsx` (blob 13395a4846 to 33165e5592) and `apps/web/tests/cards-ui.test.tsx` (blob d227ab16f2 to 36b95a7b7b).
The other ten files of B25.10 have the same blob ids on both commits (checked with `git rev-parse <commit>:<path>`). Commits after `60bc3423` add
documents only (evidence, the review file, manifest, stage log, TASKS.md; no path under `apps packages mcp skills config scripts`).

Run: 2026-11-22, one shared-lock hold (`vc-testlock.sh`, slot 0, free RAM 1.66 GB; the call queued at 20:45 and ran from about 21:43, so about 58 minutes were lock wait),
from `D:/vc/.worktrees/counsellor-panel/apps/web`. Raw output: `precheck-run-60bc342.txt` (same folder). The same hold also ran the falsification
(see `falsify-60bc342.md`). Every command below was run on the tested commit.

## Commands and counts

| # | Command (run in apps/web) | tests | pass | fail | skipped |
|---|---|---|---|---|---|
| 1 | `timeout 900 pnpm exec tsx --test tests/cards-api.test.ts` | 18 | 18 | 0 | 0 |
| 2 | `timeout 900 pnpm exec tsx --test tests/cards-ui.test.tsx` | 28 | 28 | 0 | 0 |
| 3 | `timeout 900 pnpm exec tsx --test tests/ui.test.tsx` | 22 | 22 | 0 | 0 |
| 4 | `timeout 900 pnpm exec tsx --test tests/api.test.ts` | 14 | 14 | 0 | 0 |
| 5 | `timeout 900 pnpm exec tsx --test tests/session-api.test.ts` | 3 | 3 | 0 | 0 |
| 6 | `timeout 900 pnpm exec tsx --test tests/new-session-ui.test.tsx` | 5 | 5 | 0 | 0 |
| 7 | `timeout 900 pnpm exec tsc --noEmit` | exit 0, no output | | | |
| 8 | `git diff --name-only 9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` | lists exactly the 12 files of B25.10 | | | |
| 9 | `git log --oneline 9256b85a..HEAD -- qa/contracts` | one line: `8d8051a5 qa: fold counsellor-panel criterion as B25 (13 clauses) + plan verdict CHANGES-NEEDED` (checker commit) | | | |

cards-ui went from 22 to 28 tests (six added for the repair). Not run: any admin test, any other web test file, the package's full test script, any test
outside `apps/web`. No existing test file was changed. Tests 3 to 6 are the existing web tests that touch the edited files and stay green.

## Red first for the repair (before CardsPanel.tsx was changed)

`tdd-logs/red-repair-60bc342.txt`: the six new tests plus a temporary stub with the OLD behaviour (answers shown in arrival order, button `disabled` while busy,
no `aria-live`): 28 tests, 23 pass, 5 fail. The five that failed are the latest-request-wins test (P1), the Refresh-ignored-while-in-flight test (P2),
the load-that-throws test (P1), the never-`disabled`-while-busy test (P2) and the live-region test (P3). The sixth, the quiet-toggle test (P4), passed on the
old stub (the stub already sent the toggle's value); it is proved by mutant P4 in `falsify-60bc342.md` instead. After the real change: 28 of 28 (row 2).

## Per clause (what changed since `precheck-e2c9e40.md`)

Clauses B25.1 to B25.13 are proved by the same tests as in `precheck-e2c9e40.md`; the rows that depend on `CardsPanel.tsx` or `cards-ui.test.tsx` were re-run here
(commands 2 to 4). New proof added by the repair, all in `cards-ui.test.tsx`:

| Review point | Clause touched | What is proved by TEST | What is proved by the BROWSER only |
|---|---|---|---|
| P1 latest request wins | B25.8 | `createPanelController`: the older answer arriving last, or first, never shows and never ends the busy state; a load that throws ends as the unavailable state | that the real checkbox `onChange` calls the controller, and the real tick-then-untick leaves 3 cards and hidden 0 |
| P2 Refresh keeps focus | B25.8 | `refreshButtonProps`: never `disabled` while busy, `aria-disabled` says busy; `press()` ignored while a request is in flight; the markup has no `disabled` when idle with a request | where keyboard focus sits (`document.activeElement`), and that Enter and Space while busy send no extra request |
| P3 live region | B25.6 | markup: the cards container is `aria-live="polite"`, no other new visible word | that a screen reader announces it (not run at all) |
| P4 quiet toggle test gap | B25.8 | `toggle(true)` then `toggle(false)` send `quiet` true then false; `press()` re-sends the current value | that the real button `onClick` and checkbox `onChange` are wired to the controller (there is no DOM test setup in `apps/web`, none was added) |

## B25.13 measurement at the tested commit

Unchanged files (`seed.ts`, `runtime.ts`, `cards-service.ts` have the same blobs) and re-seen in the browser run on this head:
status `ok`; shown cards 3 (check-in 100%, widen 80%, clarify 70%), held back 2, hidden by quiet mode 0 (4 with quiet on), dropped as unverified 3
(`already_known`, `script_like`, `uncited`); pre-brief 3 known, 4 open, do-not-ask lists budget, course, destination.

## Browser run on the repaired behaviours (real browser, `next dev --webpack`, port 3172, demo mode, no `.env`, no secret set)

File: `qa/evidence/browser-counsellor-panel-2026-11-22/08-repair-walk.json` (two Playwright runs), screenshot `07-live-hi-after-repair.png`.
- Tick then untick with the first answer slowed to 3 s and the second to 0.3 s: requests sent `quiet` [true, false]; the second answered first and the older answer
  arrived last; the screen kept 3 cards, hidden 0, box unticked (an older quiet answer would show hidden 4).
- Keyboard: focus put on Refresh, Enter: busy; `document.activeElement` stayed `refresh-cards`, the button never had a `disabled` attribute (only
  `aria-disabled="true"` while busy), Enter, Enter and Space while busy produced 1 request in all, Enter when idle produced a second one.
- Hindi once: label `कार्ड फिर लाएँ`, heading `लाइव सत्र`, one request, 3 cards, console 0 errors and 0 warnings, every request to `127.0.0.1:3172`.
- The first run's keyboard and Hindi steps were cut short because the answers took up to about 5 s on the loaded machine; only its tick/untick fields count. The second run waited for the busy state to end and is the keyboard and Hindi evidence.
- Not done: a screen reader. The dev server was stopped afterwards (port 3172 no longer listening), the browser closed.
