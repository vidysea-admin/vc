# T-068 widget-stitch-layout: senior review (fresh agent, read-only)

- Returned: 2026-11-21T13:17 IST (dispatched 13:14 IST, gate record `qa/gates/widget-stitch-layout-checker-dispatch.md`).
- Reviewer: `senior-software-engineer` agent, fresh context, handoff bundle d580d0af.
- Scope: `apps/widget` diff `da97efbb..eb88fec6` (vc-widget v1.2.0).
- **VERDICT: Warning** (no Block).
- This is review evidence, not a checker verdict. Only `/checker` can PASS the unit.

## What the reviewer ran
- `node --test "apps/widget/tests/*.test.js"`: 146 tests, 146 pass, 0 fail.
- Full read of the `apps/widget/src/vc-widget.js` diff and the test diffs; field names checked against `packages/schemas/src/student-api.ts`.
- No browser run. Layout conclusions rest on two committed 360 px screenshots, the CSS and the flex arithmetic.

## Findings (reviewer confidence above 80 %)
1. **medium** `apps/widget/src/vc-widget.js:128`, `:219`, `:119`, `:178-179`, `:182`. Tap targets are smaller than v1.1.0 (44 px for pop, close, textarea, send, mic). Now 38 px header buttons, 34 px at phone width, 32 px mode toggle, 42 px send and mic. Still passes WCAG 2.2 AA (24 px), but it is a reduction on a phone-first widget and the README does not mention it. Suggested: restore 44 px for `.close` and `.pop` and min-height 44 px on send/mic, or record 38 px as deliberate and keep Close at 44 px.
2. **low** `:80-84` (`normalizeReply` profile facts). `f.value.slice(0, 200)` cuts a fact value with no ellipsis; the schema allows 1000 characters (`student-api.ts:97`). Suggested: append "…" when cut, or raise the cap to 1000.
3. **low** `:396-398` (`showReply`) against README line 46. README says the "From your profile" row appears in signed-in mode; the code renders it for any reply carrying `profileFactsUsed`. The anonymous schema rejects that field, so only a custom proxy could trigger it. Suggested: gate on `auth`, or reword the README.
4. **low** `:257-258`, `:306`. The "What I remember" button has `aria-controls="vc-memory"` but toggles only the inner `.facts` list; with no profile loaded it shows `aria-expanded=true` with nothing to see. Suggested: give `facts` an id and point `aria-controls` at it.

## Checked and found sound
- Untrusted text: every model-controlled string goes through `el(..., text)` (`textContent`, `:422-426`); chips are links only when `sanitizeUrl` returned an address, with `target=_blank` and `rel=noopener noreferrer`; non-http addresses become plain spans.
- Prototype safety: source ids in an `Object.create(null)` map; origin lookup uses `hasOwnProperty`.
- Field names match `student-api.ts:27` and `:94-99`.
- State across sheets and thread switches, failure paths (New chat stays reachable), clean-up (new handlers removed on destroy, no new timers), drag (header buttons do not start a drag).
- Layout arithmetic matches the 360 px screenshot: composer and helpline footer stay inside the panel.
- No functional regression found in send, 429 wait, crisis, voice or memory decision flows.

## Open questions from the reviewer
- `.log:has(.typing:not([hidden])) + .status` on browsers without `:has` (Firefox before 121): expected to show the status line twice; not run.
- A pending-change card that arrives while the sheets are closed is not in a live region (not new in v1.2.0).
- The memory sheet can leave the conversation about 0 px high on a phone (cap is 58 % of the panel; v1.1.0 capped at 170 px). Product call.

## Test gaps named
- Layout guarantees are checked by regexes on the source text plus screenshots, not by a real layout test.
- Missing tests: memory sheet open across `selectThread`; `selectThread` replaying `profileFactsUsed`; `fitHead` after `voiceFailed`; Esc with a sheet open; memory button before the profile loads; a truncated profile value.

## Maker note
The checker that was dispatched with this review stopped when its session closed and wrote no verdict, so no check was running on eb88fec6. Findings 1-4 were therefore folded into the unit before its first check: commit 443cb6b6 (2026-11-21), tests written first. The line numbers above are the reviewer's and do not match the file; the changes are in `normalizeReply`, `css`, `mount`, `showReply`, `refreshProfile` and `selectThread`. The three open questions and the test gaps other than "memory button before the profile loads" and "a truncated profile value" are not addressed.
