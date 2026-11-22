# host-proxy-ref (T-071) builder precheck, code commit 75a44eac

Branch `wave/host-proxy-ref`, code commit `75a44eac`. Base `4aea79fe`. Run 2026-11-22T19:21:53+05:30 to 19:23:30+05:30 (`date -Iseconds`).
This file reports statuses, counts and lengths only. No key, token, cookie, address or student text appears in it.

The batch ran in one lock acquisition: `VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh bash <scratch>/hp-batch.sh D:/vc/.worktrees/host-proxy-ref <out>`.
The batch script runs, one after the other, each under `timeout` and each written to a file (never piped to tail or head):

1. from `apps/api`: `pnpm exec tsx --test tests/host-proxy-contract.test.ts`
2. `pnpm exec tsx --test tests/partners.test.ts`
3. `pnpm exec tsx --test tests/partner-voice.test.ts`
4. `pnpm exec tsx --test tests/partner-openapi.test.ts`
5. `pnpm exec tsc --noEmit`
6. from `apps/widget`: `node --check host-proxy/vc-host-proxy.js`
7. `node --test tests/config.test.js`

The working tree was byte-identical to commit `75a44eac` for the four files when the batch ran (`git status --short` empty straight after the commit, no edit between the run and the commit). The commit after this one adds only `qa/evidence/host-proxy-ref/**`.

## Results

| # | Command (file) | tests | pass | fail | skipped | exit |
|---|---|---|---|---|---|---|
| 1 | tsx --test tests/host-proxy-contract.test.ts | 63 | 63 | 0 | 0 | 0 |
| 2 | tsx --test tests/partners.test.ts | 78 | 78 | 0 | 0 | 0 |
| 3 | tsx --test tests/partner-voice.test.ts | 40 | 40 | 0 | 0 | 0 |
| 4 | tsx --test tests/partner-openapi.test.ts | 15 | 15 | 0 | 0 | 0 |
| 5 | tsc --noEmit (apps/api) | n/a | n/a | 0 errors (output 0 bytes) | n/a | 0 |
| 6 | node --check host-proxy/vc-host-proxy.js | n/a | n/a | n/a | n/a | 0 |
| 7 | node --test tests/config.test.js (widget canary) | 12 | 12 | 0 | 0 | 0 |

An earlier run of the same batch on the draft (before the commit) had 4 red tests in the new file, all four were test-side faults, fixed in the test (see "Red then green" below). No environmental failure (no exit 134 or 137, no heap error) occurred in any run reported here.

## Per clause (test names are the spec behaviour ids; all 63 pass in command 1)

| Clause | Tests in `tests/host-proxy-contract.test.ts` | Result |
|---|---|---|
| D3.1 seven routes, nothing else | HP-1 (widget drift read, route table, hostile paths and methods 404, method override ignored); HP-12 route table matches the full path | pass |
| D3.2 identity only from the session | HP-2 (three Part A tests, two Part B tests) | pass |
| D3.3 headers built from nothing | HP-3 (two Part A, one Part B) | pass |
| D3.4 the key never leaves the server | HP-4 (six tests); HP-15 key/token/address scan of docs and handler | pass |
| D3.5 unknown age and consent left out | HP-5 (Part A, Part B fail-closed minor) | pass |
| D3.6 VC's answer reaches the widget | HP-6 (five tests, Part B 429 and revoked key) | pass |
| D3.7 refused before upstream, in order | HP-7 (four tests incl. the order test) | pass |
| D3.8 one plain 502 | HP-8 (five Part A, Part B retry once) | pass |
| D3.9 only allow-listed body fields | HP-10 (three Part A, Part B decision), HP-9 (401 without session) | pass |
| D3.10 voice mint | HP-11 (three Part A, Part B mint passes the widget's own rules) | pass |
| D3.11 no CORS | HP-13 | pass |
| D3.12 logs | HP-16 (two tests) | pass |
| D3.13 contract test against the real chat API | Part B tests: HP-1, 2, 3, 5, 6, 8, 9, 10, 11, 12, 14 (whole widget journey) | pass |
| D3.14 documents corrected in place | HP-15 (three tests) | pass |
| (node adapter, serves D3.1 and D3.7 over real HTTP) | HP-17 nodeHandler over a real node:http server (three tests) | pass |
| D3.15 scope and isolation | test "D3.15: nothing but this test imports the handler ..."; plus the checks below | pass |

## D3.15 whitelist and isolation, run on `75a44eac`

`git -C D:/vc/.worktrees/host-proxy-ref diff --name-only 4aea79fe 75a44eac` lists 8 paths:
- product and test files (4, exactly the allowed four): `apps/api/tests/host-proxy-contract.test.ts`, `apps/widget/README.md`, `apps/widget/host-proxy/vc-host-proxy.js`, `docs/partner-integration.md`.
- the unit's own plan and checker documents (4, not mine, allowed by D3.15): `docs/features/host-proxy-ref/plan.md`, `docs/features/host-proxy-ref/spec.md`, `qa/contracts/partner-chatbot.md`, `qa/verdicts/host-proxy-ref-plan.md`.

`git diff --name-only 3d43a596 75a44eac` (this commit alone) lists exactly the four product and test files and nothing else.

`git grep -n "host-proxy" -- apps/api/src packages mcp apps/widget/src apps/widget/package.json package.json`: no match (exit 1).
`git grep -n "host-proxy" -- '*package.json'`: no match (exit 1).
`git grep -n "host-proxy" -- apps/widget/nginx-widget.conf.snippet infra/ubuntu/nginx-vc.conf` (the two tracked nginx files; the two `nginxcheck.mjs` files under qa/evidence are other units' evidence): no match (exit 1).
Importers outside the unit's own docs and qa folders: only `apps/api/tests/host-proxy-contract.test.ts` imports the handler (line 27); the matches in the two documents are prose and a `require("./vc-host-proxy.js")` code sample for a host.
Copies: `git ls-files | grep vc-host-proxy` lists one file, `apps/widget/host-proxy/vc-host-proxy.js` (497 lines, 21043 bytes). The directory holds that one file only.

## Key and address scans over the four changed files, on `75a44eac`

- address shape `[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+`: 0 matches in each of the four files.
- key shape `vck_<kind>_...<20 or more key characters>`: 0 matches.
- any 43-character secret-like token after an underscore: 0 matches.
- `Bearer` followed by 20 or more key characters: 0 matches.
- `.env` in the handler and in the test: 0 matches. No `.env` file was read at any time.
- The test mints its keys at run time (`mintKey`); none is written to a file.

## Red then green (honest record)

- Test-first: the 62 tests of the first draft ran against a stub handler with no routes: 2 pass, 60 fail. The two that passed on the stub are HP-16 (a log sink that throws or rejects) and the D3.15 isolation test: both state negative or vacuous properties, so they could not be red against an empty stub. They are covered by falsification mutant 3 (HP-16 path) and by the HP-4 and D3.15 checks.
- First run on the real handler: 58 pass, 4 fail. All four were faults in the test, fixed in the test and not in the handler:
  1. HP-1 hostile list held `GET /threads/t1` with a method-override header, which is a real route (answered 200, the header ignored). Replaced by `DELETE /threads/t1` with the header in the 404 list and a new test that the override header on a real route is ignored.
  2. HP-4: `JSON.stringify(handler)` of a function is `undefined`; wrapped in `String(...)`.
  3. HP-6: a Retry-After test value outside Latin-1 cannot be built in a `Headers` object (it throws before the handler sees it); replaced by a Latin-1 character.
  4. HP-14: VC answers a replayed `clientTurnId` from its stored copy (with the phone number redacted), so the first answer and a direct replay differ; the byte comparison is now replay through the proxy against the same replay called direct.
