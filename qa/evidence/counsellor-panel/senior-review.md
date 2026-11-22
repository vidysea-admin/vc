# Senior engineering review, T-072 counsellor panel

Saved by the maker from the reviewer's hand-back on 2026-11-22. The findings are the reviewer's words (the answers section is shortened by the maker without changing a fact); the last section is the maker's.
Reviewer: a fresh `senior-software-engineer` agent (Sonnet), read-only. It read code and git only, ran no test, no typecheck and no server, and did not read qa/manifests, qa/verdicts, qa/evidence or qa/briefs.
Range reviewed: 9256b85a..545e15a1.

## Verdict: Warning

There is no block. Two behaviours should be fixed before merge: a stale-response race and lost focus on refresh. The live region and the thin component-behaviour tests are smaller.

## Findings

1. Fix before merge, medium. `apps/web/src/components/CardsPanel.tsx:203-211, 233-246`. `refresh` has no sequencing or abort. The Refresh button is disabled while busy, but the quiet checkbox is not. Tick then untick quickly and two POSTs run at once. Whichever resolves last wins. The checkbox can show unticked while the view holds the older quiet result, for example only check-ins plus a "hidden" count. A counsellor would trust a screen that contradicts its own toggle. Smallest fix: keep a `useRef` request counter and ignore any response that is not the latest. Optionally disable the checkbox while `busy`.
2. Fix before merge, medium (accessibility). `CardsPanel.tsx:247`. `disabled={busy || !request}` on the button. A button that becomes disabled under focus drops keyboard focus to the body in most browsers. After pressing Refresh by keyboard, the counsellor loses their place. Fix: use `aria-disabled` with the click handler ignoring the click while busy, or restore focus from a ref in `finally`.
3. Later, low. `CardsPanel.tsx:230-252`. Nothing announces new or changed cards to a screen reader. The section has only `aria-busy`, and there is no `aria-live`. The error banners use `role="status"`; the cards list does not. Fix: `aria-live="polite"` on the cards container, or an `aria-atomic` region. Related: there is no visible loading text, only the disabled button. This is probably deliberate, because B25.6 forbids new sentences. A "Loading" label key would be the fix.
4. Later, low. `apps/web/src/server/cards-service.ts:23`. `issuesOf` is now the third copy; `approval-service.ts:38` and `session-service.ts:30` have the others. The route's JSON-parse and `noStore` block also matches `api/sessions/route.ts`. Moving it into a shared file means editing files outside B25.10's list, so it needs an owner decision. Not a defect.
5. Later, low. `invalid.issues` can echo a caller's unrecognised key name from the Zod message. The panel renders it escaped and never sends such a body itself, so there is no leak.

## Answers (shortened)

- Route and service. The cards route has no sign-in, role or tenancy check, the same as the sibling non-admin routes (`api/sessions/route.ts`, `api/approvals/[threadId]/route.ts`, `api/demo/readback/route.ts`); B25.9 says no login. A caller can change `studentId`, but only the in-process demo db is reachable and ids outside the demo get 403 `consent_required`. In live mode `createLiveRuntime` does not set `liveCards`, so the answer is 503 and nothing is read (guarded by the source slice in `cards-api.test.ts` lines 41-48). Condition to keep: if anyone ever wires `liveCards` into the live runtime, authentication and tenancy must come first. Input goes through `LiveCardsInputSchema` (strict, 1 to 200 turns, unique `turnId`); bad input and malformed JSON get 400; a result that fails the view parse becomes 503 with an empty body; an unknown error is rethrown (`cards-service.ts:76`) and the browser gets the generic 500. There is no request body size cap and no per-turn text length limit in the schema; low risk in demo mode.
- Demo runtime. Seeded synthetic data (`demo-student-5`, a fake db, a `MockProvider`, a fake KB). No env read, no http literal and no network import in the new app and component files. Mode comes only from `VC_WEB_MODE` in `runtime.ts:22-24` and defaults to demo when unset (existing behaviour); a request cannot switch it. If a real deployment forgets the variable, the "Synthetic demo data" chip is the only warning.
- Rendering. Everything is JSX text; no `dangerouslySetInnerHTML`, no `href` built from card data. Every source shows its kind label and id. The 3-card cap is enforced twice (`.max(MAX_VISIBLE_CARDS)` in `ShownCardsSchema`, and the panel re-parses the view in `cardsViewToPanel`); a 4-card result becomes the unavailable state. `dropped` is never copied into the view; escalation `message` and `matched` are dropped at `cards-service.ts:47`.
- State. Quiet mode is `useState(false)`; no browser storage anywhere. Empty and error states have labels. The race is finding 1.
- Scope. The changed product files are exactly the 12 files of B25.10; `packages/` is untouched. The two new test files are pure additions; no existing assertion was weakened.
- Tests. Strong: `cards-ui.test.tsx` renders static markup with markers in both locales; `cards-api.test.ts` drives the real service, route and demo graph with hostile errors and secret strings. Weak: no test mounts or interacts with the component. `useState`, `refresh` and the checkbox `onChange` are never exercised. If `onChange` called `refresh(false)`, or the quiet flag were not sent from the component, the suite would still pass (it tests only the `buildCardsRequest` and `loadCards` helpers, cards-ui.test.tsx:304-316, 353-372). B25.8 "toggle sends quiet:true" therefore rests on the real-browser run alone. No test covers the race, focus or live region.
- Hindi. All 20 new keys exist in `HINDI_LABELS`, enforced by the `satisfies` type; the enum label sets are complete in both languages.

## Not looked at (reviewer)

Nothing was run. Not read: the qa manifests, verdicts, evidence and briefs; the engine's cards graph internals beyond its schemas and a search for writes; the wording of the Hindi labels; the contrast and layout of the CSS.

## Maker's disposition (not the reviewer's words)

- Repair before the check: findings 1 and 2, the `aria-live` part of finding 3 (one attribute, no new sentence), and the B25.8 test gap.
- Recorded as later items: the loading label of finding 3, findings 4 and 5, the missing body size cap, and the condition that authentication and tenancy come first if live cards are ever wired.
